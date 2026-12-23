import type { EngineLine } from '../types/chess';
import { uciLineToSan } from '../utils/pgn';

interface ParsedInfo {
  multipv: number;
  depth: number;
  scoreCp: number | null;
  scoreMate: number | null;
  pvUci: string[];
}

function parseUciInfoLine(line: string, sideToMove: 'w' | 'b'): ParsedInfo | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  if (line.includes('lowerbound') || line.includes('upperbound')) return null;

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!pvMatch || (!cpMatch && !mateMatch)) return null;

  const sign = sideToMove === 'w' ? 1 : -1;
  const depth = depthMatch ? Number(depthMatch[1]) : 0;
  const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
  const scoreCp = cpMatch ? Number(cpMatch[1]) * sign : null;
  const scoreMate = mateMatch ? Number(mateMatch[1]) * sign : null;
  const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);

  return { multipv, depth, scoreCp, scoreMate, pvUci };
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private listeners = new Set<(line: string) => void>();
  private workerUrl: string;
  private searchCounter = 0;
  private activeQueue: Promise<void> = Promise.resolve();
  private activeAbort: (() => void) | null = null;

  constructor(workerUrl = '/stockfish/stockfish-19-lite-single.js') {
    this.workerUrl = workerUrl;
  }

  public getWorkerUrl(): string {
    return this.workerUrl;
  }

  public init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker(this.workerUrl);
        this.worker = worker;

        let uciOk = false;

        const onInitMsg = (e: MessageEvent<string>) => {
          const text = typeof e.data === 'string' ? e.data : String(e.data);
          for (const line of text.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            if (trimmed === 'uciok' && !uciOk) {
              uciOk = true;
              worker.postMessage('setoption name Hash value 32');
              worker.postMessage('isready');
            } else if (trimmed === 'readyok') {
              worker.removeEventListener('message', onInitMsg);
              worker.addEventListener('message', this.handleMessage);
              resolve();
              return;
            }
          }
        };

        worker.addEventListener('message', onInitMsg);
        worker.addEventListener('error', (err) => {
          this.readyPromise = null;
          reject(new Error(`Stockfish worker error: ${err.message || 'failed to load'}`));
        });

        worker.postMessage('uci');
      } catch (err) {
        this.readyPromise = null;
        reject(err instanceof Error ? err : new Error('Failed to start Stockfish worker'));
      }
    });

    return this.readyPromise;
  }

  private handleMessage = (e: MessageEvent<string>) => {
    const text = typeof e.data === 'string' ? e.data : String(e.data);
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      for (const listener of this.listeners) {
        listener(trimmed);
      }
    }
  };

  private waitForReady(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.worker) {
        resolve();
        return;
      }
      const onLine = (line: string) => {
        if (line === 'readyok') {
          this.listeners.delete(onLine);
          resolve();
        }
      };
      this.listeners.add(onLine);
      this.worker.postMessage('isready');
    });
  }

  public stop(): void {
    this.searchCounter++;
    if (this.activeAbort) {
      this.activeAbort();
      this.activeAbort = null;
    }
    this.worker?.postMessage('stop');
  }

  public destroy(): void {
    this.stop();
    if (this.worker) {
      this.worker.postMessage('quit');
      this.worker.terminate();
      this.worker = null;
    }
    this.readyPromise = null;
    this.listeners.clear();
  }

  public analyzePosition(params: {
    fen: string;
    depth: number;
    multiPv?: number;
    onUpdate?: (lines: EngineLine[], currentDepth: number) => void;
    signal?: AbortSignal;
  }): Promise<EngineLine[]> {
    const myTicket = ++this.searchCounter;

    // Cancel any ongoing search immediately so we don't wait for old depth
    if (this.activeAbort) {
      this.activeAbort();
      this.activeAbort = null;
    }
    this.worker?.postMessage('stop');

    const run = async (): Promise<EngineLine[]> => {
      await this.init();
      if (!this.worker || myTicket !== this.searchCounter || params.signal?.aborted) {
        return [];
      }

      // Sync barrier guarantees the previous search's bestmove has flushed
      await this.waitForReady();
      if (!this.worker || myTicket !== this.searchCounter || params.signal?.aborted) {
        return [];
      }

      const { fen, depth, multiPv = 2, onUpdate, signal } = params;
      const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';

      return new Promise<EngineLine[]>((resolve) => {
        const pvMap = new Map<number, EngineLine>();
        let highestDepth = 0;
        let finished = false;

        const buildSortedLines = () =>
          Array.from(pvMap.values())
            .sort((a, b) => a.multipv - b.multipv)
            .slice(0, multiPv);

        const cleanup = () => {
          if (finished) return;
          finished = true;
          this.listeners.delete(onLine);
          if (signal) signal.removeEventListener('abort', onAbort);
          if (this.activeAbort === onAbort) this.activeAbort = null;
        };

        const onAbort = () => {
          this.worker?.postMessage('stop');
          cleanup();
          resolve(buildSortedLines());
        };

        const onLine = (line: string) => {
          if (myTicket !== this.searchCounter) {
            cleanup();
            resolve(buildSortedLines());
            return;
          }
          if (line.startsWith('info ')) {
            const parsed = parseUciInfoLine(line, sideToMove);
            if (parsed && parsed.multipv <= multiPv) {
              highestDepth = Math.max(highestDepth, parsed.depth);
              pvMap.set(parsed.multipv, {
                multipv: parsed.multipv,
                depth: parsed.depth,
                scoreCp: parsed.scoreCp,
                scoreMate: parsed.scoreMate,
                pvUci: parsed.pvUci,
                pvSan: uciLineToSan(fen, parsed.pvUci, 8),
              });
              if (onUpdate) {
                onUpdate(buildSortedLines(), highestDepth);
              }
            }
          } else if (line.startsWith('bestmove')) {
            cleanup();
            resolve(buildSortedLines());
          }
        };

        this.activeAbort = onAbort;
        if (signal) {
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener('abort', onAbort, { once: true });
        }

        this.listeners.add(onLine);
        this.worker!.postMessage(`setoption name MultiPV value ${multiPv}`);
        this.worker!.postMessage(`position fen ${fen}`);
        this.worker!.postMessage(`go depth ${depth}`);
      });
    };

    const next = this.activeQueue.then(run, run);
    this.activeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}
