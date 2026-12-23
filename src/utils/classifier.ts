import { Chess, type Square } from 'chess.js';
import type {
  ClassificationCounts,
  EngineLine,
  EvaluatedMove,
  GameHeaders,
  GameSummary,
  LoadedGame,
  MoveClassification,
} from '../types/chess';
import { isBookMove, matchOpening } from '../data/openings';

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bgColor: string;
  description: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    color: '#1baca6',
    bgColor: '#1baca6',
    description: 'A great sacrifice that keeps or wins the advantage',
  },
  great: {
    id: 'great',
    label: 'Great',
    symbol: '!',
    color: '#5c8bb0',
    bgColor: '#5c8bb0',
    description: 'The only move that preserves your position',
  },
  best: {
    id: 'best',
    label: 'Best',
    symbol: '★',
    color: '#81b64c',
    bgColor: '#81b64c',
    description: 'The engine’s top choice',
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    symbol: '✓+',
    color: '#96bc4b',
    bgColor: '#769656',
    description: 'Nearly as strong as the best move',
  },
  good: {
    id: 'good',
    label: 'Good',
    symbol: '✓',
    color: '#95af8a',
    bgColor: '#6f8f5c',
    description: 'A solid move',
  },
  book: {
    id: 'book',
    label: 'Book',
    symbol: 'B',
    color: '#a88865',
    bgColor: '#a88865',
    description: 'Established opening theory',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#f7c631',
    bgColor: '#f7c631',
    description: 'A weak move that gives your opponent a chance',
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    symbol: '?',
    color: '#e58f2a',
    bgColor: '#e58f2a',
    description: 'A clear error that worsens your position',
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    symbol: '×',
    color: '#ee6b6e',
    bgColor: '#ee6b6e',
    description: 'Missed a strong tactic after opponent’s mistake',
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    symbol: '??',
    color: '#ca3431',
    bgColor: '#ca3431',
    description: 'A serious mistake that could cost the game',
  },
};

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/**
 * Convert centipawns or mate score (White's perspective) into White's winning percentage [0..100].
 */
export function scoreToWhiteWinPct(scoreCp: number | null, scoreMate: number | null): number {
  if (scoreMate !== null && scoreMate !== undefined) {
    if (scoreMate > 0) return 100;
    if (scoreMate < 0) return 0;
  }
  const cp = scoreCp ?? 0;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function formatEval(scoreCp: number | null, scoreMate: number | null): string {
  if (scoreMate !== null && scoreMate !== undefined) {
    return `${scoreMate > 0 ? '+' : '-'}M${Math.abs(scoreMate)}`;
  }
  const cp = scoreCp ?? 0;
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function computeMoveAccuracy(winPctLoss: number): number {
  if (winPctLoss <= 0) return 100;
  const acc = 103.1668 * Math.exp(-0.04354 * winPctLoss) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

function getPieceValue(type: string): number {
  switch (type) {
    case 'p':
      return 1;
    case 'n':
    case 'b':
      return 3;
    case 'r':
      return 5;
    case 'q':
      return 9;
    case 'k':
      return 100;
    default:
      return 0;
  }
}

function getPieceName(type: string): string {
  switch (type) {
    case 'p':
      return 'pawn';
    case 'n':
      return 'knight';
    case 'b':
      return 'bishop';
    case 'r':
      return 'rook';
    case 'q':
      return 'queen';
    case 'k':
      return 'king';
    default:
      return 'piece';
  }
}

function isSacrifice(fenBefore: string, fenAfter: string, moveUci: string): boolean {
  try {
    const beforeBoard = new Chess(fenBefore);
    const toSq = moveUci.slice(2, 4) as Square;
    const fromSq = moveUci.slice(0, 2) as Square;
    const movedPiece = beforeBoard.get(fromSq);
    if (!movedPiece || movedPiece.type === 'p' || movedPiece.type === 'k') return false;

    const capturedOnTarget = beforeBoard.get(toSq);
    const capturedVal = capturedOnTarget ? getPieceValue(capturedOnTarget.type) : 0;
    const movedVal = getPieceValue(movedPiece.type);

    // If we captured equal or higher value material, it's a winning/equal capture, not a sacrifice
    if (capturedVal >= movedVal) return false;

    const afterBoard = new Chess(fenAfter);
    const oppCapturesOnTo = afterBoard
      .moves({ verbose: true })
      .filter((m) => m.to === toSq && m.captured);

    if (oppCapturesOnTo.length === 0) return false;

    // Pick opponent's lowest-value piece that can capture on toSq
    oppCapturesOnTo.sort((a, b) => getPieceValue(a.piece) - getPieceValue(b.piece));
    const cheapestOppCapture = oppCapturesOnTo[0];
    const cheapestAttackerVal = getPieceValue(cheapestOppCapture.piece);

    // Simulate opponent capturing on toSq and check if mover can recapture
    const simAfterOppCap = new Chess(fenAfter);
    const capRes = simAfterOppCap.move(cheapestOppCapture.san);
    if (!capRes) return false;

    const moverRecaptures = simAfterOppCap
      .moves({ verbose: true })
      .filter((m) => m.to === toSq && m.captured);

    if (moverRecaptures.length === 0) {
      // Opponent captures the moved piece cleanly for free! (Net material sacrifice >= 2)
      return movedVal - capturedVal >= 2;
    }

    // Even if mover recaptures the cheapest attacker, is it still an exchange/material sacrifice?
    // e.g., Queen (9) or Rook (5) or Knight (3) captured by a Pawn (1) or Bishop (3) after taking a smaller piece
    const netMaterialGivenUp = movedVal - capturedVal - cheapestAttackerVal;
    return netMaterialGivenUp >= 1 && (movedVal - capturedVal >= 2);
  } catch {
    return false;
  }
}

/**
 * Inspect tactical motifs on the board after the move (forks, hanging pieces, mate threats).
 */
function detectTacticalContext(params: {
  move: LoadedGame['moves'][number];
  evalBeforeLines: EngineLine[];
  evalAfterLines: EngineLine[];
}): {
  forkTargets: string[];
  hangsMovedPiece: boolean;
  allowsReplyCaptureSan: string | null;
  allowsReplyPieceName: string | null;
  allowsMateIn: number | null;
  missedMateIn: number | null;
  findsMateIn: number | null;
  wonFreePiece: string | null;
} {
  const { move, evalBeforeLines, evalAfterLines } = params;
  const mover = move.color;
  const opp = mover === 'w' ? 'b' : 'w';

  let forkTargets: string[] = [];
  let hangsMovedPiece = false;
  let allowsReplyCaptureSan: string | null = null;
  let allowsReplyPieceName: string | null = null;
  let wonFreePiece: string | null = null;

  const topBefore = evalBeforeLines[0];
  const topAfter = evalAfterLines[0];

  // Check mate scores from mover's perspective
  const mateBeforeForMover =
    topBefore?.scoreMate !== null && topBefore?.scoreMate !== undefined
      ? mover === 'w'
        ? topBefore.scoreMate
        : -topBefore.scoreMate
      : null;

  const mateAfterForMover =
    topAfter?.scoreMate !== null && topAfter?.scoreMate !== undefined
      ? mover === 'w'
        ? topAfter.scoreMate
        : -topAfter.scoreMate
      : null;

  const allowsMateIn =
    mateAfterForMover !== null && mateAfterForMover < 0 ? Math.abs(mateAfterForMover) : null;
  const findsMateIn =
    mateAfterForMover !== null && mateAfterForMover > 0 ? mateAfterForMover : null;
  const missedMateIn =
    mateBeforeForMover !== null && mateBeforeForMover > 0 && (mateAfterForMover === null || mateAfterForMover <= 0)
      ? mateBeforeForMover
      : null;

  try {
    const beforeBoard = new Chess(move.fenBefore);
    const afterBoard = new Chess(move.fenAfter);
    const movedPiece = afterBoard.get(move.to as Square);

    // Check if opponent's best engine reply captures a piece immediately
    const oppBestUci = topAfter?.pvUci[0];
    const oppBestSan = topAfter?.pvSan[0] ?? null;
    if (oppBestUci && oppBestUci.length >= 4) {
      const oppTo = oppBestUci.slice(2, 4) as Square;
      const targetPiece = afterBoard.get(oppTo);
      if (targetPiece && targetPiece.color === mover) {
        allowsReplyCaptureSan = oppBestSan;
        allowsReplyPieceName = getPieceName(targetPiece.type);
        if (oppTo === move.to) {
          hangsMovedPiece = true;
        }
      }
    }

    // Detect if this move captured an undefended piece cleanly
    if (move.isCapture) {
      const capturedOnBefore = beforeBoard.get(move.to as Square);
      const recaptures = afterBoard.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
      if (capturedOnBefore && recaptures.length === 0 && capturedOnBefore.type !== 'p') {
        wonFreePiece = getPieceName(capturedOnBefore.type);
      }
    }

    // Detect fork by the moved piece (create flipped-turn copy to test pseudo-captures from `to`)
    if (movedPiece && movedPiece.type !== 'k') {
      const parts = move.fenAfter.split(' ');
      parts[1] = mover;
      parts[3] = '-'; // clear en passant
      const probe = new Chess(parts.join(' '));
      const attacks = probe
        .moves({ square: move.to as Square, verbose: true })
        .filter((m) => m.captured);

      const movedVal = getPieceValue(movedPiece.type);
      const highTargets = new Set<string>();
      for (const atk of attacks) {
        const capType = atk.captured!;
        const capVal = getPieceValue(capType);
        // Forking King + higher/undefended pieces, or 2 pieces worth >= moved piece
        const attackedByOpp = afterBoard.isAttacked(atk.to as Square, opp);
        if (capVal >= movedVal || !attackedByOpp || capType === 'k') {
          highTargets.add(getPieceName(capType));
        }
      }
      if (highTargets.size >= 2) {
        forkTargets = Array.from(highTargets);
      }
    }
  } catch {
    // ignore heuristic errors on unusual FENs
  }

  return {
    forkTargets,
    hangsMovedPiece,
    allowsReplyCaptureSan,
    allowsReplyPieceName,
    allowsMateIn,
    missedMateIn,
    findsMateIn,
    wonFreePiece,
  };
}

export function classifyMove(params: {
  move: LoadedGame['moves'][number];
  sanHistoryUpToMove: string[];
  prevClassification: MoveClassification | null;
  prevWinPctLoss: number;
  evalBeforeLines: EngineLine[];
  evalAfterLines: EngineLine[];
  isLastMoveMate: boolean;
}): EvaluatedMove {
  const {
    move,
    sanHistoryUpToMove,
    prevClassification,
    prevWinPctLoss,
    evalBeforeLines,
    evalAfterLines,
    isLastMoveMate,
  } = params;

  const topLineBefore = evalBeforeLines[0] ?? {
    multipv: 1,
    depth: 0,
    scoreCp: 0,
    scoreMate: null,
    pvUci: [],
    pvSan: [],
  };
  const secondLineBefore = evalBeforeLines[1] ?? null;
  const topLineAfter = evalAfterLines[0] ?? {
    multipv: 1,
    depth: 0,
    scoreCp: isLastMoveMate ? (move.color === 'w' ? 10000 : -10000) : 0,
    scoreMate: isLastMoveMate ? (move.color === 'w' ? 1 : -1) : null,
    pvUci: [],
    pvSan: [],
  };

  const bestMoveUci = topLineBefore.pvUci[0] ?? null;
  const bestMoveSan = topLineBefore.pvSan[0] ?? null;
  const isEngineBest = bestMoveUci === move.uci;

  const whiteWinBefore = scoreToWhiteWinPct(topLineBefore.scoreCp, topLineBefore.scoreMate);
  const whiteWinAfter = isLastMoveMate
    ? move.color === 'w'
      ? 100
      : 0
    : scoreToWhiteWinPct(topLineAfter.scoreCp, topLineAfter.scoreMate);

  const winPctBefore = move.color === 'w' ? whiteWinBefore : 100 - whiteWinBefore;
  const winPctAfter = move.color === 'w' ? whiteWinAfter : 100 - whiteWinAfter;
  const winPctLoss = isEngineBest ? 0 : Math.max(0, winPctBefore - winPctAfter);

  const accuracy = computeMoveAccuracy(winPctLoss);

  // Full ECO book check (up to 16 moves / 32 plies)
  const openingMatch = move.index < 32 ? isBookMove(sanHistoryUpToMove) : null;
  const currentOpening = matchOpening(sanHistoryUpToMove);

  let classification: MoveClassification;

  if (openingMatch && winPctLoss < 6) {
    classification = 'book';
  } else if (isLastMoveMate) {
    classification = 'best';
  } else {
    let gapToSecond = 0;
    if (secondLineBefore) {
      const whiteWinSecond = scoreToWhiteWinPct(secondLineBefore.scoreCp, secondLineBefore.scoreMate);
      const secondMoverWin = move.color === 'w' ? whiteWinSecond : 100 - whiteWinSecond;
      gapToSecond = winPctBefore - secondMoverWin;
    }

    const oppJustBlundered =
      prevClassification === 'blunder' || prevClassification === 'mistake' || prevWinPctLoss >= 12;

    if (
      move.index >= 8 &&
      winPctLoss <= 1.2 &&
      winPctAfter >= 45 &&
      winPctBefore < 92 &&
      isSacrifice(move.fenBefore, move.fenAfter, move.uci) &&
      (gapToSecond >= 5 || winPctAfter >= 65)
    ) {
      classification = 'brilliant';
    } else if (isEngineBest && gapToSecond >= 14 && winPctAfter >= 40) {
      classification = 'great';
    } else if (isEngineBest || winPctLoss <= 1.0) {
      classification = 'best';
    } else if (winPctLoss <= 2.5) {
      classification = 'excellent';
    } else if (winPctLoss <= 5.5) {
      classification = 'good';
    } else if (oppJustBlundered && winPctLoss >= 12 && winPctBefore >= 60) {
      classification = 'miss';
    } else if (winPctLoss <= 10.0) {
      classification = 'inaccuracy';
    } else if (winPctLoss <= 20.0) {
      classification = 'mistake';
    } else {
      classification = 'blunder';
    }
  }

  const tactics = detectTacticalContext({
    move,
    evalBeforeLines,
    evalAfterLines,
  });

  const coachComment = buildCoachComment({
    move,
    classification,
    bestMoveSan,
    isEngineBest,
    openingName: currentOpening?.name,
    isLastMoveMate,
    tactics,
  });

  return {
    index: move.index,
    moveNumber: move.moveNumber,
    color: move.color,
    san: move.san,
    uci: move.uci,
    from: move.from,
    to: move.to,
    promotion: move.promotion,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    evalBefore: {
      scoreCp: topLineBefore.scoreCp,
      scoreMate: topLineBefore.scoreMate,
      bestMoveUci,
      bestMoveSan,
      secondScoreCp: secondLineBefore?.scoreCp ?? null,
      secondScoreMate: secondLineBefore?.scoreMate ?? null,
      lines: evalBeforeLines,
    },
    evalAfter: {
      scoreCp: isLastMoveMate ? (move.color === 'w' ? 10000 : -10000) : topLineAfter.scoreCp,
      scoreMate: isLastMoveMate ? (move.color === 'w' ? 1 : -1) : topLineAfter.scoreMate,
      lines: evalAfterLines,
    },
    winPctBefore,
    winPctAfter,
    winPctLoss,
    evalBarWhitePct: whiteWinAfter,
    accuracy,
    classification,
    openingName: currentOpening?.name,
    coachComment,
    isCapture: move.isCapture,
    isCheck: move.isCheck,
    isCastle: move.isCastle,
    isPromotion: move.isPromotion,
  };
}

function buildCoachComment(params: {
  move: LoadedGame['moves'][number];
  classification: MoveClassification;
  bestMoveSan: string | null;
  isEngineBest: boolean;
  openingName?: string;
  isLastMoveMate: boolean;
  tactics: ReturnType<typeof detectTacticalContext>;
}): string {
  const { move, classification, bestMoveSan, isEngineBest, openingName, isLastMoveMate, tactics } = params;
  const alt = bestMoveSan && !isEngineBest ? ` ${bestMoveSan} was best.` : '';

  if (isLastMoveMate) {
    return `${move.san} delivers checkmate! Game over.`;
  }

  const forkText =
    tactics.forkTargets.length >= 2
      ? ` It forks the opponent’s ${tactics.forkTargets.slice(0, 2).join(' and ')}.`
      : '';

  const mateFoundText =
    tactics.findsMateIn && tactics.findsMateIn <= 5
      ? ` Leads to forced checkmate in ${tactics.findsMateIn}.`
      : '';

  const wonPieceText = tactics.wonFreePiece ? ` Wins a free ${tactics.wonFreePiece}!` : '';

  switch (classification) {
    case 'brilliant':
      return `${move.san} is a brilliant sacrifice!${forkText}${mateFoundText}${
        !forkText && !mateFoundText
          ? move.isCheck
            ? ' Giving up material with check breaks open the enemy king.'
            : ' Giving up material creates unstoppable pressure.'
          : ''
      }`;

    case 'great':
      return `${move.san} is a great find — the only move that keeps control.${forkText}${wonPieceText}${mateFoundText}`;

    case 'best':
      if (move.isCastle) return `${move.san} is the best move — getting the king to safety and connecting the rooks.`;
      if (move.isPromotion) return `${move.san} promotes cleanly and is the engine’s top choice.${mateFoundText}`;
      return `${move.san} is the best move.${forkText || wonPieceText || mateFoundText || ' Maintains maximum pressure.'}`;

    case 'excellent':
      return `${move.san} is an excellent move, virtually equal to the engine’s top choice.${forkText}${alt}`;

    case 'good':
      if (move.isCastle) return `${move.san} is a solid move, tucking the king safely away.${alt}`;
      return `${move.san} is a solid move.${alt}`;

    case 'book':
      return openingName
        ? `Book move in the ${openingName}.`
        : `${move.san} follows established opening theory.`;

    case 'inaccuracy':
      if (tactics.allowsMateIn) {
        return `${move.san} is an inaccuracy that creates mating danger (mate in ${tactics.allowsMateIn}).${alt}`;
      }
      return `${move.san} is an inaccuracy that lets some advantage slip.${alt}`;

    case 'mistake':
      if (tactics.allowsMateIn) {
        return `${move.san} is a mistake allowing forced mate in ${tactics.allowsMateIn}.${alt}`;
      }
      if (tactics.missedMateIn) {
        return `${move.san} misses a forced checkmate in ${tactics.missedMateIn}!${alt}`;
      }
      if (tactics.allowsReplyCaptureSan && tactics.allowsReplyPieceName) {
        return `${move.san} is a mistake — it lets your opponent play ${tactics.allowsReplyCaptureSan}, winning a ${tactics.allowsReplyPieceName}.${alt}`;
      }
      return `${move.san} is a mistake that gives up significant advantage.${alt}`;

    case 'miss':
      if (tactics.missedMateIn) {
        return `Missed checkmate in ${tactics.missedMateIn}! ${bestMoveSan ?? 'The winning move'} would have ended the game.`;
      }
      return `You missed a big tactic after your opponent’s error!${bestMoveSan ? ` ${bestMoveSan} would have punished it.` : ''}`;

    case 'blunder':
      if (tactics.allowsMateIn) {
        return `${move.san} is a blunder — it allows forced checkmate in ${tactics.allowsMateIn}!${alt}`;
      }
      if (tactics.hangsMovedPiece && tactics.allowsReplyCaptureSan && tactics.allowsReplyPieceName) {
        return `${move.san} is a blunder — it hangs your ${tactics.allowsReplyPieceName} to ${tactics.allowsReplyCaptureSan}.${alt}`;
      }
      if (tactics.allowsReplyCaptureSan && tactics.allowsReplyPieceName) {
        return `${move.san} is a blunder — your ${tactics.allowsReplyPieceName} can be captured with ${tactics.allowsReplyCaptureSan}.${alt}`;
      }
      if (tactics.missedMateIn) {
        return `${move.san} is a blunder that throws away checkmate in ${tactics.missedMateIn}!${alt}`;
      }
      return `${move.san} is a blunder that swings the evaluation sharply.${alt}`;
  }
}

export function emptyCounts(): ClassificationCounts {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

/**
 * Volatility-weighted + harmonic CAPS2-style accuracy calculation (closer to Chess.com & Lichess).
 */
function computeCapsAccuracy(moves: EvaluatedMove[], color: 'w' | 'b'): number {
  const sideMoves = moves.filter((m) => m.color === color && m.classification !== 'book');
  if (sideMoves.length === 0) return 100;

  // Build sliding-window volatility weights across all game plies
  const allWinPcts = [50, ...moves.map((m) => m.evalBarWhitePct)];
  const windowSize = Math.max(2, Math.min(8, Math.floor(moves.length / 8) || 2));

  const weights: number[] = [];
  const accs: number[] = [];

  for (const m of sideMoves) {
    const start = Math.max(0, m.index + 1 - Math.floor(windowSize / 2));
    const end = Math.min(allWinPcts.length, start + windowSize);
    const slice = allWinPcts.slice(start, end);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / slice.length;
    const stdDev = Math.sqrt(variance);
    // Clamp volatility weight [0.5 .. 12] like CAPS/Lichess
    const weight = Math.max(0.5, Math.min(12, stdDev));
    weights.push(weight);
    accs.push(Math.max(1, m.accuracy));
  }

  // Weighted mean
  let weightedSum = 0;
  let totalWeight = 0;
  for (let i = 0; i < accs.length; i++) {
    weightedSum += accs[i] * weights[i];
    totalWeight += weights[i];
  }
  const weightedMean = totalWeight > 0 ? weightedSum / totalWeight : 100;

  // Harmonic mean (penalizes big errors naturally like CAPS2)
  const invSum = accs.reduce((a, b) => a + 1 / Math.max(5, b), 0);
  const harmonicMean = accs.length / invSum;

  const combined = (weightedMean + harmonicMean) / 2;
  return Math.round(Math.max(0, Math.min(100, combined)) * 10) / 10;
}

function estimateRatingFromAccuracy(accuracy: number, headers: GameHeaders, color: 'w' | 'b'): number {
  const baseElo = Number(color === 'w' ? headers.whiteElo : headers.blackElo);
  const accElo = Math.round(
    Math.max(400, Math.min(3100, 350 + Math.pow(Math.max(0, accuracy - 15) / 85, 2.2) * 2650))
  );
  if (Number.isFinite(baseElo) && baseElo > 300) {
    return Math.round(accElo * 0.65 + baseElo * 0.35);
  }
  return accElo;
}

export function buildGameSummary(moves: EvaluatedMove[], headers: GameHeaders): GameSummary {
  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();

  for (const m of moves) {
    if (m.color === 'w') {
      whiteCounts[m.classification]++;
    } else {
      blackCounts[m.classification]++;
    }
  }

  const whiteAccuracy = computeCapsAccuracy(moves, 'w');
  const blackAccuracy = computeCapsAccuracy(moves, 'b');

  const opening = matchOpening(moves.map((m) => m.san));

  return {
    whiteAccuracy,
    blackAccuracy,
    whiteEstimatedRating: estimateRatingFromAccuracy(whiteAccuracy, headers, 'w'),
    blackEstimatedRating: estimateRatingFromAccuracy(blackAccuracy, headers, 'b'),
    whiteCounts,
    blackCounts,
    openingName: opening?.name ?? headers.opening ?? 'Unknown Opening',
    openingEco: opening?.eco ?? headers.eco ?? '',
    totalPlies: moves.length,
  };
}
