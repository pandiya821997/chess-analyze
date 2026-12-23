import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlipVertical2,
  GitBranch,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  AlertTriangle,
  Palette,
  Square as StopIcon,
  UserCheck,
  Waypoints,
} from 'lucide-react';
import type {
  BoardTheme,
  BoardThemeId,
  EngineLine,
  EvaluatedMove,
  LoadedGame,
  MoveClassification,
} from './types/chess';
import { SAMPLE_GAMES } from './data/sampleGames';
import { parsePgnGame } from './utils/pgn';
import {
  buildGameSummary,
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  classifyMove,
  formatEval,
} from './utils/classifier';
import { fetchLatestGamesForUser, SEALED_USERNAME } from './utils/chessComApi';
import { StockfishEngine } from './engine/stockfishEngine';
import { ChessBoard, type BoardArrow } from './components/ChessBoard';
import { ClassificationIcon } from './components/ClassificationIcon';
import { EvalBar } from './components/EvalBar';
import { EvalGraph } from './components/EvalGraph';
import { ImportModal } from './components/ImportModal';
import { TopMovesCard } from './components/TopMovesCard';
import { playChessSound } from './utils/sound';

const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  green: {
    id: 'green',
    name: 'Chess.com Green',
    light: '#eeeed2',
    dark: '#769656',
    highlightLight: '#f6f669',
    highlightDark: '#baca2b',
    coordLight: '#769656',
    coordDark: '#eeeed2',
  },
  brown: {
    id: 'brown',
    name: 'Classic Wood',
    light: '#f0d9b5',
    dark: '#b58863',
    highlightLight: '#f7ec74',
    highlightDark: '#dac34b',
    coordLight: '#b58863',
    coordDark: '#f0d9b5',
  },
  blue: {
    id: 'blue',
    name: 'Tournament Blue',
    light: '#eae9d2',
    dark: '#4b7399',
    highlightLight: '#f5f282',
    highlightDark: '#75a3c7',
    coordLight: '#4b7399',
    coordDark: '#eae9d2',
  },
  slate: {
    id: 'slate',
    name: 'Dark Slate',
    light: '#c4c7cc',
    dark: '#57606f',
    highlightLight: '#dfe47b',
    highlightDark: '#8b9b49',
    coordLight: '#57606f',
    coordDark: '#c4c7cc',
  },
};

type DepthPreset = {
  id: string;
  label: string;
  depth: number;
};

const DEPTH_PRESETS: DepthPreset[] = [
  { id: 'fast', label: 'Fast (D10)', depth: 10 },
  { id: 'balanced', label: 'Balanced (D12)', depth: 12 },
  { id: 'deep', label: 'Deep (D15)', depth: 15 },
  { id: 'pro', label: 'Ultra (D18)', depth: 18 },
];

type EngineFlavor = 'lite' | 'full';

export default function App() {
  const [loadedGame, setLoadedGame] = useState<LoadedGame>(() => parsePgnGame(SAMPLE_GAMES[2].pgn));
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [initialPositionLines, setInitialPositionLines] = useState<EngineLine[]>([]);
  const [evaluatedMoves, setEvaluatedMoves] = useState<EvaluatedMove[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [engineError, setEngineError] = useState<string | null>(null);
  const [fetchingLatest, setFetchingLatest] = useState(true);

  const [depthPreset, setDepthPreset] = useState<DepthPreset>(DEPTH_PRESETS[1]);
  const [engineFlavor, setEngineFlavor] = useState<EngineFlavor>('lite');
  const [flipped, setFlipped] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [showTop3Arrows, setShowTop3Arrows] = useState(false);
  const [hoveredMoveUci, setHoveredMoveUci] = useState<string | null>(null);
  const [themeId, setThemeId] = useState<BoardThemeId>('green');
  const [sideTab, setSideTab] = useState<'review' | 'moves' | 'engine'>('review');
  const [importOpen, setImportOpen] = useState(false);
  const [autoPlaying, setAutoPlaying] = useState(false);

  // Interactive variation / explore mode
  const [branchMoves, setBranchMoves] = useState<
    Array<{ san: string; uci: string; from: string; to: string; fenAfter: string }>
  >([]);
  const [branchLines, setBranchLines] = useState<EngineLine[]>([]);
  const [branchDepth, setBranchDepth] = useState<number>(0);
  const [liveLines, setLiveLines] = useState<EngineLine[]>([]);
  const [liveDepth, setLiveDepth] = useState<number>(0);

  const engineRef = useRef<StockfishEngine | null>(null);
  const reviewAbortRef = useRef<AbortController | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);

  const getOrCreateEngine = useCallback(() => {
    const targetUrl =
      engineFlavor === 'full'
        ? '/stockfish/stockfish-19-single.js'
        : '/stockfish/stockfish-19-lite-single.js';

    if (engineRef.current && engineRef.current.getWorkerUrl() !== targetUrl) {
      engineRef.current.destroy();
      engineRef.current = null;
    }
    if (!engineRef.current) {
      engineRef.current = new StockfishEngine(targetUrl);
    }
    return engineRef.current;
  }, [engineFlavor]);

  useEffect(() => {
    return () => {
      reviewAbortRef.current?.abort();
      liveAbortRef.current?.abort();
      engineRef.current?.destroy();
    };
  }, []);

  const inBranchMode = branchMoves.length > 0;

  const activePosition = useMemo(() => {
    if (inBranchMode) {
      const last = branchMoves[branchMoves.length - 1];
      return {
        fen: last.fenAfter,
        lastMove: { from: last.from, to: last.to },
      };
    }
    if (currentPly === 0) {
      return { fen: loadedGame.initialFen, lastMove: null };
    }
    const mv = loadedGame.moves[currentPly - 1];
    return {
      fen: mv?.fenAfter ?? loadedGame.initialFen,
      lastMove: mv ? { from: mv.from, to: mv.to } : null,
    };
  }, [branchMoves, currentPly, inBranchMode, loadedGame]);

  const activeEvalMove: EvaluatedMove | null = useMemo(() => {
    if (inBranchMode || currentPly === 0) return null;
    return evaluatedMoves[currentPly - 1] ?? null;
  }, [evaluatedMoves, currentPly, inBranchMode]);

  const summary = useMemo(() => {
    if (evaluatedMoves.length === 0) return null;
    return buildGameSummary(evaluatedMoves, loadedGame.headers);
  }, [evaluatedMoves, loadedGame.headers]);

  const evalPositionSmart = useCallback(
    async (engine: StockfishEngine, fen: string, depth: number, multiPv: number, signal: AbortSignal) => {
      const chess = new Chess(fen);
      if (chess.isCheckmate()) {
        const winnerIsWhite = chess.turn() === 'b';
        return {
          isTerminalMate: true,
          lines: [
            {
              multipv: 1,
              depth,
              scoreCp: null,
              scoreMate: winnerIsWhite ? 1 : -1,
              pvUci: [],
              pvSan: [],
            },
          ] as EngineLine[],
        };
      }
      if (chess.isDraw() || chess.isStalemate()) {
        return {
          isTerminalMate: false,
          lines: [
            {
              multipv: 1,
              depth,
              scoreCp: 0,
              scoreMate: null,
              pvUci: [],
              pvSan: [],
            },
          ] as EngineLine[],
        };
      }
      const lines = await engine.analyzePosition({ fen, depth, multiPv, signal });
      return { isTerminalMate: false, lines };
    },
    []
  );

  const runGameReview = useCallback(
    async (game: LoadedGame, depth: number) => {
      reviewAbortRef.current?.abort();
      liveAbortRef.current?.abort();
      const ac = new AbortController();
      reviewAbortRef.current = ac;

      setEngineError(null);
      setIsAnalyzing(true);
      setInitialPositionLines([]);
      setEvaluatedMoves([]);
      setAnalysisProgress({ done: 0, total: game.moves.length });

      try {
        const engine = getOrCreateEngine();
        await engine.init();

        const positionLines: EngineLine[][] = [];
        const initEval = await evalPositionSmart(engine, game.initialFen, depth, 3, ac.signal);
        if (ac.signal.aborted) return;
        positionLines.push(initEval.lines);
        setInitialPositionLines(initEval.lines);

        const nextEvaluated: EvaluatedMove[] = [];
        let prevClassification: MoveClassification | null = null;
        let prevWinLoss = 0;

        for (let i = 0; i < game.moves.length; i++) {
          if (ac.signal.aborted) return;
          const mv = game.moves[i];

          const afterEval = await evalPositionSmart(engine, mv.fenAfter, depth, 3, ac.signal);
          if (ac.signal.aborted) return;
          positionLines.push(afterEval.lines);

          const sanHistory = game.moves.slice(0, i + 1).map((m) => m.san);
          const ev = classifyMove({
            move: mv,
            sanHistoryUpToMove: sanHistory,
            prevClassification,
            prevWinPctLoss: prevWinLoss,
            evalBeforeLines: positionLines[i],
            evalAfterLines: positionLines[i + 1],
            isLastMoveMate: afterEval.isTerminalMate,
          });

          prevClassification = ev.classification;
          prevWinLoss = ev.winPctLoss;
          nextEvaluated.push(ev);

          setEvaluatedMoves([...nextEvaluated]);
          setAnalysisProgress({ done: i + 1, total: game.moves.length });
        }
      } catch (err) {
        if (!ac.signal.aborted) {
          setEngineError(err instanceof Error ? err.message : 'Stockfish analysis failed.');
        }
      } finally {
        if (!ac.signal.aborted) {
          setIsAnalyzing(false);
        }
      }
    },
    [evalPositionSmart, getOrCreateEngine]
  );

  const handleLoadPgn = useCallback(
    (pgn: string, autoReview: boolean) => {
      const game = parsePgnGame(pgn);
      setLoadedGame(game);
      setCurrentPly(0);
      setBranchMoves([]);
      setAutoPlaying(false);
      setSideTab('review');

      // Automatically orient the board from Pandiya8297's perspective
      const sealedLower = SEALED_USERNAME.toLowerCase();
      if (game.headers.black.toLowerCase() === sealedLower) {
        setFlipped(true);
      } else if (game.headers.white.toLowerCase() === sealedLower) {
        setFlipped(false);
      }

      if (autoReview) {
        runGameReview(game, depthPreset.depth);
      } else {
        setEvaluatedMoves([]);
      }
    },
    [depthPreset.depth, runGameReview]
  );

  // On startup, automatically fetch Pandiya8297's most recent game from Chess.com and review it
  useEffect(() => {
    let cancelled = false;

    async function bootstrapLatestUserGame() {
      setFetchingLatest(true);
      try {
        const { games } = await fetchLatestGamesForUser(SEALED_USERNAME, 1);
        if (cancelled) return;
        if (games.length > 0 && games[0].pgn) {
          handleLoadPgn(games[0].pgn, true);
          return;
        }
      } catch {
        // Fallback silently to default game if offline or API rate-limited
      } finally {
        if (!cancelled) setFetchingLatest(false);
      }
      if (!cancelled) {
        runGameReview(loadedGame, depthPreset.depth);
      }
    }

    bootstrapLatestUserGame();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live analysis when in Explore/Branch mode OR on Engine tab when not full-reviewing
  useEffect(() => {
    if (isAnalyzing) return;
    if (!inBranchMode && sideTab !== 'engine') return;

    liveAbortRef.current?.abort();
    const ac = new AbortController();
    liveAbortRef.current = ac;

    const fen = activePosition.fen;
    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const mate = chess.isCheckmate();
      const winnerIsWhite = chess.turn() === 'b';
      const terminal: EngineLine[] = [
        {
          multipv: 1,
          depth: 0,
          scoreCp: mate ? (winnerIsWhite ? 10000 : -10000) : 0,
          scoreMate: mate ? (winnerIsWhite ? 1 : -1) : null,
          pvUci: [],
          pvSan: [],
        },
      ];
      if (inBranchMode) setBranchLines(terminal);
      else setLiveLines(terminal);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const engine = getOrCreateEngine();
        await engine.analyzePosition({
          fen,
          depth: Math.max(depthPreset.depth, 15),
          multiPv: 3,
          signal: ac.signal,
          onUpdate: (lines, d) => {
            if (ac.signal.aborted) return;
            if (inBranchMode) {
              setBranchLines(lines);
              setBranchDepth(d);
            } else {
              setLiveLines(lines);
              setLiveDepth(d);
            }
          },
        });
      } catch {
        // ignore abort/engine transitions
      }
    }, 80);

    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [activePosition.fen, depthPreset.depth, getOrCreateEngine, inBranchMode, isAnalyzing, sideTab]);

  const goToPly = useCallback(
    (targetPly: number, playAudio = true) => {
      const clamped = Math.max(0, Math.min(loadedGame.moves.length, targetPly));
      setBranchMoves([]);
      if (clamped !== currentPly && playAudio && clamped > 0) {
        const mv = loadedGame.moves[clamped - 1];
        const ev = evaluatedMoves[clamped - 1];
        if (ev?.classification === 'blunder') playChessSound('blunder', soundEnabled);
        else if (mv.isCheck) playChessSound('check', soundEnabled);
        else if (mv.isCastle) playChessSound('castle', soundEnabled);
        else if (mv.isPromotion) playChessSound('promote', soundEnabled);
        else if (mv.isCapture) playChessSound('capture', soundEnabled);
        else playChessSound('move', soundEnabled);
      }
      setCurrentPly(clamped);
    },
    [currentPly, evaluatedMoves, loadedGame.moves, soundEnabled]
  );

  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      const chess = new Chess(activePosition.fen);
      try {
        const res = chess.move({ from, to, promotion });
        if (!res) return;

        if (!inBranchMode && currentPly < loadedGame.moves.length) {
          const nextMain = loadedGame.moves[currentPly];
          if (nextMain.from === res.from && nextMain.to === res.to && (nextMain.promotion || '') === (res.promotion || '')) {
            goToPly(currentPly + 1, true);
            return;
          }
        }

        if (res.san.includes('+') || res.san.includes('#')) playChessSound('check', soundEnabled);
        else if (res.captured) playChessSound('capture', soundEnabled);
        else playChessSound('move', soundEnabled);

        setAutoPlaying(false);
        setBranchMoves((prev) => [
          ...prev,
          {
            san: res.san,
            uci: `${res.from}${res.to}${res.promotion ?? ''}`,
            from: res.from,
            to: res.to,
            fenAfter: chess.fen(),
          },
        ]);
      } catch {
        // illegal move
      }
    },
    [activePosition.fen, currentPly, goToPly, inBranchMode, loadedGame.moves, soundEnabled]
  );

  useEffect(() => {
    if (!autoPlaying) return;
    if (currentPly >= loadedGame.moves.length) {
      setAutoPlaying(false);
      return;
    }
    const t = setTimeout(() => {
      goToPly(currentPly + 1, true);
    }, 900);
    return () => clearTimeout(t);
  }, [autoPlaying, currentPly, goToPly, loadedGame.moves.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (importOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAutoPlaying(false);
        goToPly(currentPly + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAutoPlaying(false);
        if (inBranchMode) {
          setBranchMoves((prev) => prev.slice(0, -1));
        } else {
          goToPly(currentPly - 1);
        }
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault();
        setAutoPlaying(false);
        goToPly(0, false);
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault();
        setAutoPlaying(false);
        goToPly(loadedGame.moves.length, false);
      } else if (e.key === 'f' || e.key === 'F') {
        setFlipped((v) => !v);
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoPlaying((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPly, goToPly, importOpen, inBranchMode, loadedGame.moves.length]);

  const displayEval = useMemo(() => {
    if (inBranchMode) {
      const top = branchLines[0];
      return { scoreCp: top?.scoreCp ?? 0, scoreMate: top?.scoreMate ?? null };
    }
    if (sideTab === 'engine' && liveLines.length > 0 && !isAnalyzing) {
      const top = liveLines[0];
      return { scoreCp: top.scoreCp, scoreMate: top.scoreMate };
    }
    if (activeEvalMove) {
      return {
        scoreCp: activeEvalMove.evalAfter.scoreCp,
        scoreMate: activeEvalMove.evalAfter.scoreMate,
      };
    }
    return { scoreCp: 20, scoreMate: null };
  }, [activeEvalMove, branchLines, inBranchMode, isAnalyzing, liveLines, sideTab]);

  const activeEngineLines = useMemo(() => {
    if (inBranchMode) return branchLines;
    if (sideTab === 'engine' && liveLines.length > 0) return liveLines;
    if (currentPly === 0) return initialPositionLines;
    return activeEvalMove?.evalAfter.lines ?? [];
  }, [activeEvalMove, branchLines, currentPly, inBranchMode, initialPositionLines, liveLines, sideTab]);

  const activeEngineDepth = inBranchMode
    ? branchDepth
    : sideTab === 'engine' && liveDepth > 0
      ? liveDepth
      : activeEngineLines[0]?.depth ?? depthPreset.depth;

  const boardArrows: BoardArrow[] = useMemo(() => {
    const arrows: BoardArrow[] = [];
    const seen = new Set<string>();
    const addArrow = (uci: string | null | undefined, color: string) => {
      if (!uci || uci.length < 4) return;
      const key = `${uci.slice(0, 4)}-${color}`;
      if (seen.has(key)) return;
      seen.add(key);
      arrows.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), color });
    };

    if (hoveredMoveUci) {
      addArrow(hoveredMoveUci, '#4ea8de');
      return arrows;
    }

    if (!showBestArrow && !showTop3Arrows) return arrows;

    if (showTop3Arrows && activeEngineLines.length > 0) {
      const palette = ['#81b64c', '#4ea8de', '#f7c631'];
      activeEngineLines.slice(0, 3).forEach((line, idx) => {
        addArrow(line.pvUci[0], palette[idx] ?? '#81b64c');
      });
      return arrows;
    }

    // Standard single best-move arrow mode:
    // 1. If reviewing a suboptimal move, show what the missed best move was (green)
    if (!inBranchMode && activeEvalMove && activeEvalMove.evalBefore.bestMoveUci) {
      const missedBest = activeEvalMove.evalBefore.bestMoveUci;
      if (missedBest !== activeEvalMove.uci && activeEvalMove.classification !== 'book') {
        addArrow(missedBest, '#81b64c');
      }
    }

    // 2. Always show the current position's #1 best next move (cyan/blue if mistake arrow is already green, else green)
    const nextBest = activeEngineLines[0]?.pvUci[0];
    if (nextBest) {
      addArrow(nextBest, arrows.length > 0 ? '#4ea8de' : '#81b64c');
    }

    return arrows;
  }, [activeEngineLines, activeEvalMove, hoveredMoveUci, inBranchMode, showBestArrow, showTop3Arrows]);

  const jumpNextKeyMoment = () => {
    if (evaluatedMoves.length === 0) return;
    const criticalSet = new Set<MoveClassification>(['blunder', 'miss', 'mistake', 'brilliant', 'great']);
    const startIdx = currentPly;
    for (let i = startIdx; i < evaluatedMoves.length; i++) {
      if (criticalSet.has(evaluatedMoves[i].classification)) {
        goToPly(i + 1);
        return;
      }
    }
    for (let i = 0; i < startIdx; i++) {
      if (criticalSet.has(evaluatedMoves[i].classification)) {
        goToPly(i + 1);
        return;
      }
    }
  };

  const jumpToClassification = (cls: MoveClassification) => {
    const afterCurrent = evaluatedMoves.find((m) => m.index >= currentPly && m.classification === cls);
    const wrapped = afterCurrent ?? evaluatedMoves.find((m) => m.classification === cls);
    if (wrapped) goToPly(wrapped.index + 1);
  };

  const theme = BOARD_THEMES[themeId];
  const topPlayer = flipped
    ? { name: loadedGame.headers.white, elo: loadedGame.headers.whiteElo, color: 'white' as const, acc: summary?.whiteAccuracy }
    : { name: loadedGame.headers.black, elo: loadedGame.headers.blackElo, color: 'black' as const, acc: summary?.blackAccuracy };

  const bottomPlayer = flipped
    ? { name: loadedGame.headers.black, elo: loadedGame.headers.blackElo, color: 'black' as const, acc: summary?.blackAccuracy }
    : { name: loadedGame.headers.white, elo: loadedGame.headers.whiteElo, color: 'white' as const, acc: summary?.whiteAccuracy };

  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: LoadedGame['moves'][number];
      black?: LoadedGame['moves'][number];
    }> = [];
    for (let i = 0; i < loadedGame.moves.length; i += 2) {
      rows.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: loadedGame.moves[i],
        black: loadedGame.moves[i + 1],
      });
    }
    return rows;
  }, [loadedGame.moves]);

  const handlePlayUciMove = useCallback(
    (uci: string) => {
      if (!uci || uci.length < 4) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = uci.length > 4 ? uci[4] : undefined;
      setHoveredMoveUci(null);
      handleUserMove(from, to, promo);
    },
    [handleUserMove]
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">♞</div>
          <span>ChessReview</span>
          <span className="brand-badge">Stockfish 19</span>
        </div>

        <div className="topbar-actions">
          <select
            className="field-select"
            style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
            value={depthPreset.id}
            disabled={isAnalyzing}
            onChange={(e) => {
              const found = DEPTH_PRESETS.find((d) => d.id === e.target.value);
              if (found) setDepthPreset(found);
            }}
            title="Analysis search depth"
          >
            {DEPTH_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <select
            className="field-select"
            style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
            value={engineFlavor}
            disabled={isAnalyzing}
            onChange={(e) => setEngineFlavor(e.target.value as EngineFlavor)}
            title="Choose Stockfish 19 WASM binary"
          >
            <option value="lite">SF19 Lite (Fast)</option>
            <option value="full">SF19 Full NNUE (99MB)</option>
          </select>

          <button className="btn btn-secondary" onClick={() => setImportOpen(true)}>
            <UserCheck size={14} color="#81b64c" /> {SEALED_USERNAME}
          </button>

          <button className="btn btn-secondary" onClick={() => setImportOpen(true)}>
            <Upload size={14} /> Import Game
          </button>

          {isAnalyzing ? (
            <button
              className="btn btn-secondary"
              style={{ borderColor: 'rgba(202, 52, 49, 0.5)', color: '#ffb3b1' }}
              onClick={() => {
                reviewAbortRef.current?.abort();
                engineRef.current?.stop();
                setIsAnalyzing(false);
              }}
            >
              <StopIcon size={14} /> Stop
            </button>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => runGameReview(loadedGame, depthPreset.depth)}
            >
              <Sparkles size={14} /> Review Game
            </button>
          )}
        </div>
      </header>

      <main className="workspace">
        <section className="board-column">
          <div className="player-bar">
            <div className="player-info">
              <div className={`player-avatar ${topPlayer.color}`}>
                {topPlayer.color === 'white' ? '♔' : '♚'}
              </div>
              <span className="player-name">{topPlayer.name}</span>
              {topPlayer.elo && <span className="player-elo">({topPlayer.elo})</span>}
            </div>
            {topPlayer.acc !== undefined && (
              <span className="player-acc-pill">{topPlayer.acc.toFixed(1)}% Acc</span>
            )}
          </div>

          <div className="board-row">
            <EvalBar
              scoreCp={displayEval.scoreCp}
              scoreMate={displayEval.scoreMate}
              flipped={flipped}
            />

            <ChessBoard
              fen={activePosition.fen}
              theme={theme}
              flipped={flipped}
              lastMove={activePosition.lastMove}
              badge={
                !inBranchMode && activeEvalMove
                  ? { square: activeEvalMove.to, classification: activeEvalMove.classification }
                  : null
              }
              arrows={boardArrows}
              interactive={true}
              onUserMove={handleUserMove}
            />
          </div>

          <div className="player-bar">
            <div className="player-info">
              <div className={`player-avatar ${bottomPlayer.color}`}>
                {bottomPlayer.color === 'white' ? '♔' : '♚'}
              </div>
              <span className="player-name">{bottomPlayer.name}</span>
              {bottomPlayer.elo && <span className="player-elo">({bottomPlayer.elo})</span>}
            </div>
            {bottomPlayer.acc !== undefined && (
              <span className="player-acc-pill">{bottomPlayer.acc.toFixed(1)}% Acc</span>
            )}
          </div>

          {inBranchMode && (
            <div
              className="player-bar"
              style={{
                background: 'rgba(92, 139, 176, 0.16)',
                borderColor: 'rgba(92, 139, 176, 0.45)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, minWidth: 0 }}>
                <GitBranch size={15} color="#7db5e0" />
                <span style={{ fontWeight: 700, color: '#c4e0f7' }}>Variation:</span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    color: '#bab7b2',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {branchMoves.map((m) => m.san).join(' ')}
                </span>
              </div>
              <button
                className="btn btn-secondary"
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setBranchMoves([])}
              >
                <RotateCcw size={12} /> Return to Game
              </button>
            </div>
          )}

          <div className="controls-bar">
            <div className="controls-group">
              <button
                className="control-btn"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(0, false);
                }}
                disabled={currentPly === 0 && !inBranchMode}
                title="First move (Home)"
              >
                <ChevronFirst size={18} />
              </button>
              <button
                className="control-btn"
                onClick={() => {
                  setAutoPlaying(false);
                  if (inBranchMode) setBranchMoves((p) => p.slice(0, -1));
                  else goToPly(currentPly - 1);
                }}
                disabled={currentPly === 0 && !inBranchMode}
                title="Previous move (Left Arrow)"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="control-btn"
                onClick={() => setAutoPlaying((v) => !v)}
                disabled={inBranchMode || currentPly >= loadedGame.moves.length}
                title="Play / Pause (Space)"
              >
                {autoPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button
                className="control-btn"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(currentPly + 1);
                }}
                disabled={inBranchMode || currentPly >= loadedGame.moves.length}
                title="Next move (Right Arrow)"
              >
                <ChevronRight size={18} />
              </button>
              <button
                className="control-btn"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(loadedGame.moves.length, false);
                }}
                disabled={inBranchMode || currentPly >= loadedGame.moves.length}
                title="Last move (End)"
              >
                <ChevronLast size={18} />
              </button>
            </div>

            <div className="controls-group">
              <button
                className={`btn-icon ${showBestArrow ? 'active' : ''}`}
                onClick={() => setShowBestArrow((v) => !v)}
                title="Toggle best-move arrow"
              >
                <Sparkles size={16} />
              </button>
              <button
                className={`btn-icon ${showTop3Arrows ? 'active' : ''}`}
                onClick={() => setShowTop3Arrows((v) => !v)}
                title="Show Top 3 move arrows on board"
              >
                <Waypoints size={16} />
              </button>
              <button
                className="btn-icon"
                onClick={() => setFlipped((v) => !v)}
                title="Flip board (F)"
              >
                <FlipVertical2 size={16} />
              </button>
              <button
                className="btn-icon"
                onClick={() => {
                  const ids: BoardThemeId[] = ['green', 'brown', 'blue', 'slate'];
                  const next = ids[(ids.indexOf(themeId) + 1) % ids.length];
                  setThemeId(next);
                }}
                title={`Theme: ${theme.name} (click to switch)`}
              >
                <Palette size={16} />
              </button>
              <button
                className="btn-icon"
                onClick={() => setSoundEnabled((v) => !v)}
                title={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
              >
                {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
            </div>
          </div>
        </section>

        <aside className="side-panel">
          <div className="panel-tabs">
            <button
              className={`panel-tab ${sideTab === 'review' ? 'active' : ''}`}
              onClick={() => setSideTab('review')}
            >
              <Sparkles size={14} /> Report
            </button>
            <button
              className={`panel-tab ${sideTab === 'moves' ? 'active' : ''}`}
              onClick={() => setSideTab('moves')}
            >
              Moves ({loadedGame.moves.length})
            </button>
            <button
              className={`panel-tab ${sideTab === 'engine' ? 'active' : ''}`}
              onClick={() => setSideTab('engine')}
            >
              <Cpu size={14} /> Engine
            </button>
          </div>

          <div className="panel-body">
            {engineError && <div className="error-banner">{engineError}</div>}

            {fetchingLatest && (
              <div className="progress-card">
                <div className="progress-header">
                  <span>Fetching latest game for {SEALED_USERNAME} from Chess.com...</span>
                </div>
              </div>
            )}

            {isAnalyzing && (
              <div className="progress-card">
                <div className="progress-header">
                  <span>Analyzing with Stockfish 19 ({depthPreset.label})...</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#a4d96c' }}>
                    {analysisProgress.done}/{analysisProgress.total}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${
                        analysisProgress.total > 0
                          ? (analysisProgress.done / analysisProgress.total) * 100
                          : 5
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Coach Card */}
            {!inBranchMode && activeEvalMove ? (
              <div className="coach-card">
                <ClassificationIcon classification={activeEvalMove.classification} size={36} />
                <div className="coach-content">
                  <div className="coach-title">
                    <span>
                      {activeEvalMove.moveNumber}
                      {activeEvalMove.color === 'w' ? '.' : '...'} {activeEvalMove.san} is{' '}
                      <span style={{ color: CLASSIFICATION_META[activeEvalMove.classification].color }}>
                        {CLASSIFICATION_META[activeEvalMove.classification].label}
                      </span>
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12,
                        color: '#bab7b2',
                      }}
                    >
                      {formatEval(activeEvalMove.evalAfter.scoreCp, activeEvalMove.evalAfter.scoreMate)}
                    </span>
                  </div>
                  <div className="coach-text">{activeEvalMove.coachComment}</div>
                </div>
              </div>
            ) : !inBranchMode && currentPly === 0 ? (
              <div className="coach-card">
                <div className="coach-badge" style={{ backgroundColor: '#81b64c' }}>
                  ♞
                </div>
                <div className="coach-content">
                  <div className="coach-title">
                    <span>{summary?.openingName || 'Starting Position'}</span>
                    {summary?.openingEco && (
                      <span style={{ fontSize: 11.5, color: '#8b8882', fontFamily: 'var(--font-mono)' }}>
                        {summary.openingEco}
                      </span>
                    )}
                  </div>
                  <div className="coach-text">
                    Use arrow keys or click Next Move to step through the review, or drag pieces anytime to explore variations with Stockfish 19.
                  </div>
                </div>
              </div>
            ) : null}

            {/* Top 3 Best Moves & 0-100 Winning Meter */}
            {(sideTab === 'review' || inBranchMode) && (
              <TopMovesCard
                fen={activePosition.fen}
                lines={activeEngineLines}
                isLoading={isAnalyzing || inBranchMode}
                onPlayMoveUci={handlePlayUciMove}
                onHoverMoveUci={setHoveredMoveUci}
              />
            )}

            <EvalGraph
              evaluatedMoves={evaluatedMoves}
              totalMoves={loadedGame.moves.length}
              currentPly={currentPly}
              onJumpToPly={(ply) => goToPly(ply, false)}
            />

            {sideTab === 'review' && (
              <>
                {summary && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#8b8882' }}>
                        CAPS ACCURACY &amp; RATING
                      </span>
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '4px 9px', fontSize: 11.5 }}
                        onClick={jumpNextKeyMoment}
                      >
                        <AlertTriangle size={12} color="#f7c631" /> Next Key Moment
                      </button>
                    </div>

                    <div className="accuracy-grid">
                      <div className="accuracy-card">
                        <span className="accuracy-label">White Accuracy</span>
                        <span
                          className="accuracy-value"
                          style={{ color: summary.whiteAccuracy >= 85 ? '#a4d96c' : '#f5f3f0' }}
                        >
                          {summary.whiteAccuracy.toFixed(1)}%
                        </span>
                        <span className="rating-pill">
                          Est. {summary.whiteEstimatedRating}
                        </span>
                      </div>
                      <div className="accuracy-card">
                        <span className="accuracy-label">Black Accuracy</span>
                        <span
                          className="accuracy-value"
                          style={{ color: summary.blackAccuracy >= 85 ? '#a4d96c' : '#f5f3f0' }}
                        >
                          {summary.blackAccuracy.toFixed(1)}%
                        </span>
                        <span className="rating-pill">
                          Est. {summary.blackEstimatedRating}
                        </span>
                      </div>
                    </div>

                    <div className="breakdown-table">
                      <div
                        className="breakdown-row"
                        style={{
                          background: '#262421',
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#8b8882',
                          textTransform: 'uppercase',
                        }}
                      >
                        <span>Move Quality</span>
                        <span style={{ textAlign: 'center' }}>White</span>
                        <span style={{ textAlign: 'center' }}>Black</span>
                      </div>
                      {CLASSIFICATION_ORDER.map((cls) => {
                        const meta = CLASSIFICATION_META[cls];
                        const wc = summary.whiteCounts[cls];
                        const bc = summary.blackCounts[cls];
                        return (
                          <button
                            key={cls}
                            className="breakdown-row"
                            style={{ width: '100%', textAlign: 'left' }}
                            onClick={() => jumpToClassification(cls)}
                            title={
                              wc + bc > 0
                                ? `Click to jump to a ${meta.label} move`
                                : meta.description
                            }
                          >
                            <span className="breakdown-label">
                              <ClassificationIcon classification={cls} size={19} />
                              <span style={{ color: wc + bc > 0 ? '#f5f3f0' : '#7a7772' }}>
                                {meta.label}
                              </span>
                            </span>
                            <span
                              className="breakdown-count"
                              style={{ color: wc > 0 ? meta.color : '#5a5753' }}
                            >
                              {wc}
                            </span>
                            <span
                              className="breakdown-count"
                              style={{ color: bc > 0 ? meta.color : '#5a5753' }}
                            >
                              {bc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            {sideTab === 'moves' && (
              <div className="move-list">
                {moveRows.map((row) => {
                  const wEval = row.white ? evaluatedMoves[row.white.index] : undefined;
                  const bEval = row.black ? evaluatedMoves[row.black.index] : undefined;
                  const wActive = !inBranchMode && currentPly === (row.white?.index ?? -2) + 1;
                  const bActive = !inBranchMode && currentPly === (row.black?.index ?? -2) + 1;
                  return (
                    <div key={row.moveNumber} className="move-row">
                      <span className="move-row-num">{row.moveNumber}.</span>

                      {row.white ? (
                        <button
                          className={`move-cell ${wActive ? 'active' : ''}`}
                          onClick={() => goToPly(row.white!.index + 1)}
                        >
                          <span className="move-cell-left">
                            {wEval && (
                              <ClassificationIcon classification={wEval.classification} size={17} />
                            )}
                            <span>{row.white.san}</span>
                          </span>
                          {wEval && (
                            <span className="move-eval">
                              {formatEval(wEval.evalAfter.scoreCp, wEval.evalAfter.scoreMate)}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}

                      {row.black ? (
                        <button
                          className={`move-cell ${bActive ? 'active' : ''}`}
                          onClick={() => goToPly(row.black!.index + 1)}
                        >
                          <span className="move-cell-left">
                            {bEval && (
                              <ClassificationIcon classification={bEval.classification} size={17} />
                            )}
                            <span>{row.black.san}</span>
                          </span>
                          {bEval && (
                            <span className="move-eval">
                              {formatEval(bEval.evalAfter.scoreCp, bEval.evalAfter.scoreMate)}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {sideTab === 'engine' && (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: '#8b8882',
                    fontWeight: 600,
                  }}
                >
                  <span>STOCKFISH 19 • MULTI-PV</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>Depth {activeEngineDepth}</span>
                </div>

                <div className="engine-lines-card">
                  {activeEngineLines.length === 0 ? (
                    <div style={{ padding: 12, fontSize: 12.5, color: '#8b8882' }}>
                      Calculating best lines...
                    </div>
                  ) : (
                    activeEngineLines.map((line) => {
                      const evalStr = formatEval(line.scoreCp, line.scoreMate);
                      const isPos =
                        line.scoreMate !== null ? line.scoreMate >= 0 : (line.scoreCp ?? 0) >= 0;
                      return (
                        <div key={line.multipv} className="engine-line-row">
                          <span className={`engine-score ${isPos ? 'pos' : 'neg'}`}>
                            {evalStr}
                          </span>
                          <span className="engine-pv" title={line.pvSan.join(' ')}>
                            {line.pvSan.join(' ')}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <div style={{ fontSize: 12, color: '#8b8882', lineHeight: 1.5 }}>
                  Tip: Click or drag any piece on the board to test "what-if" lines — Stockfish 19 will immediately evaluate your custom variation.
                </div>
              </>
            )}
          </div>
        </aside>
      </main>

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onLoadPgn={handleLoadPgn}
      />
    </div>
  );
}
