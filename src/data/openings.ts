import ecoData from './ecoOpenings.json';

export interface OpeningEntry {
  eco: string;
  name: string;
  moves: string; // space-separated SAN prefix
}

export const OPENINGS: OpeningEntry[] = ecoData as OpeningEntry[];

// Exact line -> OpeningEntry
const exactOpeningMap = new Map<string, OpeningEntry>();
// Any prefix along a known ECO book line -> OpeningEntry
const bookPrefixMap = new Map<string, OpeningEntry>();
let maxBookPlies = 0;

for (const entry of OPENINGS) {
  const tokens = entry.moves.split(' ').filter(Boolean);
  if (tokens.length === 0) continue;
  if (tokens.length > maxBookPlies) maxBookPlies = tokens.length;

  const fullKey = tokens.join(' ');
  exactOpeningMap.set(fullKey, entry);

  for (let len = 1; len <= tokens.length; len++) {
    const prefix = tokens.slice(0, len).join(' ');
    if (!bookPrefixMap.has(prefix)) {
      bookPrefixMap.set(prefix, entry);
    }
  }
}

export function matchOpening(sanMoves: string[]): OpeningEntry | null {
  const limit = Math.min(sanMoves.length, maxBookPlies);
  for (let len = limit; len >= 1; len--) {
    const key = sanMoves.slice(0, len).join(' ');
    const exact = exactOpeningMap.get(key);
    if (exact) return exact;
  }
  return null;
}

export function isBookMove(sanMovesUpToPly: string[]): OpeningEntry | null {
  if (sanMovesUpToPly.length === 0 || sanMovesUpToPly.length > maxBookPlies) return null;
  const key = sanMovesUpToPly.join(' ');
  return exactOpeningMap.get(key) ?? bookPrefixMap.get(key) ?? null;
}
