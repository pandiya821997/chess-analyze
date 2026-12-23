import { Chess } from 'chess.js';
import type { GameHeaders, LoadedGame } from '../types/chess';

export function parsePgnGame(rawPgn: string): LoadedGame {
  const cleaned = rawPgn.trim();
  if (!cleaned) {
    throw new Error('Please paste a valid PGN.');
  }

  const chess = new Chess();
  chess.loadPgn(cleaned);

  const rawHeaders = chess.header();
  const headers: GameHeaders = {
    white: rawHeaders['White'] || 'White',
    black: rawHeaders['Black'] || 'Black',
    whiteElo: rawHeaders['WhiteElo'] || undefined,
    blackElo: rawHeaders['BlackElo'] || undefined,
    result: rawHeaders['Result'] || '*',
    date: rawHeaders['Date'] || undefined,
    event: rawHeaders['Event'] || undefined,
    timeControl: rawHeaders['TimeControl'] || undefined,
    eco: rawHeaders['ECO'] || undefined,
    opening: rawHeaders['Opening'] || undefined,
  };

  const history = chess.history({ verbose: true });
  if (history.length === 0) {
    throw new Error('No moves found in this PGN.');
  }

  const initialFen = rawHeaders['FEN'] || new Chess().fen();
  const replay = new Chess(initialFen);
  const moves: LoadedGame['moves'] = [];

  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    const fenBefore = replay.fen();
    const res = replay.move(h.san);
    if (!res) continue;
    const fenAfter = replay.fen();
    const uci = `${res.from}${res.to}${res.promotion ?? ''}`;
    moves.push({
      index: i,
      moveNumber: Math.floor(i / 2) + 1,
      color: res.color,
      san: res.san,
      uci,
      from: res.from,
      to: res.to,
      promotion: res.promotion,
      fenBefore,
      fenAfter,
      isCapture: Boolean(res.captured),
      isCheck: res.san.includes('+') || res.san.includes('#'),
      isCastle: res.flags.includes('k') || res.flags.includes('q'),
      isPromotion: Boolean(res.promotion),
    });
  }

  return {
    pgn: cleaned,
    headers,
    initialFen,
    moves,
  };
}

export function uciLineToSan(fen: string, uciMoves: string[], maxPlies = 8): string[] {
  const chess = new Chess(fen);
  const san: string[] = [];
  for (let i = 0; i < Math.min(uciMoves.length, maxPlies); i++) {
    const uci = uciMoves[i];
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const m = chess.move({ from, to, promotion });
      if (!m) break;
      san.push(m.san);
    } catch {
      break;
    }
  }
  return san;
}
