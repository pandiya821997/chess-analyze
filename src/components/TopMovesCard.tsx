import React from 'react';
import type { EngineLine } from '../types/chess';
import { formatEval, scoreToWhiteWinPct } from '../utils/classifier';

interface TopMovesCardProps {
  fen: string;
  lines: EngineLine[];
  isLoading: boolean;
  onPlayMoveUci: (uci: string) => void;
  onHoverMoveUci: (uci: string | null) => void;
}

export const TopMovesCard: React.FC<TopMovesCardProps> = ({
  fen,
  lines,
  isLoading,
  onPlayMoveUci,
  onHoverMoveUci,
}) => {
  const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const topLine = lines[0];

  const whiteWinRaw = topLine ? scoreToWhiteWinPct(topLine.scoreCp, topLine.scoreMate) : 50;
  const whiteRating = Math.round(whiteWinRaw);
  const blackRating = Math.round(100 - whiteWinRaw);
  const sideRating = sideToMove === 'w' ? whiteRating : blackRating;
  const sideLabel = sideToMove === 'w' ? 'White' : 'Black';

  const getWinColor = (score: number) => {
    if (score >= 65) return '#81b64c';
    if (score >= 52) return '#a4d96c';
    if (score >= 45) return '#bab7b2';
    if (score >= 30) return '#e58f2a';
    return '#ca3431';
  };

  return (
    <div className="top-moves-card">
      {/* 0 to Max (100) Winning Meter */}
      <div className="win-meter-section">
        <div className="win-meter-header">
          <span className="win-meter-title">
            WINNING RATING (0 → 100)
          </span>
          <span className="win-meter-badge" style={{ color: getWinColor(sideRating) }}>
            {sideLabel} to move: <strong>{sideRating}</strong>/100
          </span>
        </div>

        <div className="win-meter-bar" title={`White: ${whiteRating}/100 • Black: ${blackRating}/100`}>
          <div className="win-meter-white" style={{ width: `${Math.max(4, Math.min(96, whiteWinRaw))}%` }}>
            {whiteRating >= 18 && <span>W {whiteRating}</span>}
          </div>
          <div className="win-meter-black">
            {blackRating >= 18 && <span>B {blackRating}</span>}
          </div>
        </div>
      </div>

      {/* Top 3 Best Moves */}
      <div className="top-moves-header">
        <span>TOP 3 BEST MOVES ({sideLabel.toUpperCase()})</span>
        {topLine?.depth ? (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#8b8882' }}>
            D{topLine.depth}
          </span>
        ) : null}
      </div>

      {lines.length === 0 ? (
        <div style={{ padding: '10px 12px', fontSize: 12, color: '#8b8882' }}>
          {isLoading ? 'Calculating top 3 moves with Stockfish 19...' : 'No legal moves available.'}
        </div>
      ) : (
        <div className="top-moves-list">
          {lines.slice(0, 3).map((line, idx) => {
            const moveUci = line.pvUci[0];
            const moveSan = line.pvSan[0] || moveUci || '—';
            const restSan = line.pvSan.slice(1, 5).join(' ');
            const whitePct = scoreToWhiteWinPct(line.scoreCp, line.scoreMate);
            const moverWinRating = Math.round(sideToMove === 'w' ? whitePct : 100 - whitePct);
            const evalText = formatEval(line.scoreCp, line.scoreMate);
            const isWhiteBetter =
              line.scoreMate !== null ? line.scoreMate >= 0 : (line.scoreCp ?? 0) >= 0;

            const rankColors = ['#81b64c', '#5c8bb0', '#7a7772'];

            return (
              <button
                key={line.multipv}
                className="top-move-row"
                onClick={() => moveUci && onPlayMoveUci(moveUci)}
                onMouseEnter={() => moveUci && onHoverMoveUci(moveUci)}
                onMouseLeave={() => onHoverMoveUci(null)}
                title={`Click to play ${moveSan} on the board (${moverWinRating}/100 winning)`}
              >
                <div className="top-move-left">
                  <span
                    className="top-move-rank"
                    style={{ backgroundColor: rankColors[idx] ?? '#7a7772' }}
                  >
                    {idx + 1}
                  </span>
                  <span className="top-move-san">{moveSan}</span>
                  <span className={`top-move-eval ${isWhiteBetter ? 'pos' : 'neg'}`}>
                    {evalText}
                  </span>
                </div>

                <div className="top-move-right">
                  {restSan && <span className="top-move-pv">{restSan}</span>}
                  <div className="mini-win-wrap">
                    <div className="mini-win-track">
                      <div
                        className="mini-win-fill"
                        style={{
                          width: `${Math.max(4, moverWinRating)}%`,
                          backgroundColor: getWinColor(moverWinRating),
                        }}
                      />
                    </div>
                    <span
                      className="mini-win-num"
                      style={{ color: getWinColor(moverWinRating) }}
                    >
                      {moverWinRating}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
