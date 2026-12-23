export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type BoardThemeId = 'green' | 'brown' | 'blue' | 'slate';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  highlightLight: string;
  highlightDark: string;
  coordLight: string;
  coordDark: string;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  scoreCp: number | null; // White's perspective in centipawns
  scoreMate: number | null; // White's perspective: +N means White mates in N, -N means Black mates in N
  pvUci: string[];
  pvSan: string[];
}

export interface EvaluatedMove {
  index: number; // 0-based ply index (first move = 0)
  moveNumber: number; // 1-based full move number
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: {
    scoreCp: number | null;
    scoreMate: number | null;
    bestMoveUci: string | null;
    bestMoveSan: string | null;
    secondScoreCp: number | null;
    secondScoreMate: number | null;
    lines: EngineLine[];
  };
  evalAfter: {
    scoreCp: number | null;
    scoreMate: number | null;
    lines: EngineLine[];
  };
  winPctBefore: number; // perspective of side to move (0..100)
  winPctAfter: number; // perspective of side that moved (0..100)
  winPctLoss: number; // >= 0
  evalBarWhitePct: number; // 0..100 (50 = equal, 100 = White winning)
  accuracy: number; // 0..100
  classification: MoveClassification;
  openingName?: string;
  coachComment: string;
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
  isPromotion: boolean;
}

export interface ClassificationCounts {
  brilliant: number;
  great: number;
  best: number;
  excellent: number;
  good: number;
  book: number;
  inaccuracy: number;
  mistake: number;
  miss: number;
  blunder: number;
}

export interface GameSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteEstimatedRating: number;
  blackEstimatedRating: number;
  whiteCounts: ClassificationCounts;
  blackCounts: ClassificationCounts;
  openingName: string;
  openingEco: string;
  totalPlies: number;
}

export interface GameHeaders {
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  date?: string;
  event?: string;
  timeControl?: string;
  eco?: string;
  opening?: string;
}

export interface LoadedGame {
  pgn: string;
  headers: GameHeaders;
  initialFen: string;
  moves: Array<{
    index: number;
    moveNumber: number;
    color: 'w' | 'b';
    san: string;
    uci: string;
    from: string;
    to: string;
    promotion?: string;
    fenBefore: string;
    fenAfter: string;
    isCapture: boolean;
    isCheck: boolean;
    isCastle: boolean;
    isPromotion: boolean;
  }>;
}

export interface ChessComGame {
  url: string;
  pgn: string;
  time_control: string;
  end_time: number;
  rated: boolean;
  time_class: string;
  rules: string;
  white: {
    rating: number;
    result: string;
    username: string;
  };
  black: {
    rating: number;
    result: string;
    username: string;
  };
}
