import type { ChessComGame } from '../types/chess';

export const SEALED_USERNAME = 'Pandiya8297';

const inflightRequests = new Map<string, Promise<unknown>>();

async function fetchJsonWithRetry<T>(url: string, retries = 2): Promise<T> {
  const existing = inflightRequests.get(url);
  if (existing) return existing as Promise<T>;

  const promise = (async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url);
        if (res.status === 404) {
          throw new Error('NOT_FOUND');
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as T;
      } catch (err) {
        lastErr = err;
        if (err instanceof Error && err.message === 'NOT_FOUND') throw err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        }
      }
    }
    throw lastErr;
  })();

  inflightRequests.set(url, promise);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(url);
  }
}

export async function fetchChessComArchives(username: string): Promise<string[]> {
  const clean = username.trim().toLowerCase();
  if (!clean) throw new Error('Enter a Chess.com username.');
  try {
    const data = await fetchJsonWithRetry<{ archives?: string[] }>(
      `https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`
    );
    return (data.archives ?? []).slice().reverse();
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      throw new Error(`Player "${username}" not found on Chess.com.`);
    }
    throw new Error(err instanceof Error ? `Failed to fetch archives (${err.message}).` : 'Failed to fetch archives.');
  }
}

export async function fetchChessComGamesFromArchive(archiveUrl: string): Promise<ChessComGame[]> {
  const data = await fetchJsonWithRetry<{ games?: ChessComGame[] }>(archiveUrl);
  return (data.games ?? [])
    .filter((g) => g.pgn && g.rules === 'chess' && /\b1\.\s*\S+/.test(g.pgn))
    .sort((a, b) => b.end_time - a.end_time);
}

export async function fetchLatestGamesForUser(username: string, limit = 40): Promise<{
  archives: string[];
  games: ChessComGame[];
}> {
  const archives = await fetchChessComArchives(username);
  if (archives.length === 0) {
    return { archives: [], games: [] };
  }
  for (const url of archives.slice(0, 3)) {
    const games = await fetchChessComGamesFromArchive(url);
    if (games.length > 0) {
      return { archives, games: games.slice(0, limit) };
    }
  }
  return { archives, games: [] };
}

export function formatArchiveLabel(url: string): string {
  const parts = url.split('/');
  const year = parts[parts.length - 2];
  const month = Number(parts[parts.length - 1]);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[(month - 1) % 12] || month} ${year}`;
}
