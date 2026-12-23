import React from 'react';
import type { EvaluatedMove } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/classifier';

interface EvalGraphProps {
  evaluatedMoves: EvaluatedMove[];
  totalMoves: number;
  currentPly: number; // 0 = initial, 1 = after move 0, etc.
  onJumpToPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  evaluatedMoves,
  totalMoves,
  currentPly,
  onJumpToPly,
}) => {
  if (evaluatedMoves.length === 0) return null;

  const width = 360;
  const height = 84;
  const points = [50, ...evaluatedMoves.map((m) => m.evalBarWhitePct)];
  const timelineTotal = Math.max(totalMoves + 1, points.length);

  const xAt = (i: number) => (timelineTotal <= 1 ? 0 : (i / (timelineTotal - 1)) * width);
  const yAt = (whitePct: number) => height - (Math.max(0, Math.min(100, whitePct)) / 100) * height;

  const linePath = points
    .map((pct, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(pct).toFixed(1)}`)
    .join(' ');

  const lastX = xAt(points.length - 1).toFixed(1);
  const areaPath = `${linePath} L ${lastX} ${height} L 0 ${height} Z`;

  const activeX = xAt(Math.min(currentPly, timelineTotal - 1));
  const activeY = yAt(points[Math.min(currentPly, points.length - 1)]);

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (points.length - 1));
    onJumpToPly(idx);
  };

  return (
    <div className="eval-graph-card">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 11,
          color: '#8b8882',
          marginBottom: 4,
          fontWeight: 600,
        }}
      >
        <span>ADVANTAGE GRAPH</span>
        <span style={{ fontFamily: 'var(--font-mono)' }}>Click to jump</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: '100%',
          height: 84,
          display: 'block',
          background: '#1e1c1a',
          borderRadius: 5,
          cursor: 'pointer',
          overflow: 'hidden',
        }}
        onClick={handleClick}
      >
        {/* Area representing White advantage */}
        <path d={areaPath} fill="#d8d5ce" fillOpacity="0.92" />
        {/* Midline (0.0 equal) */}
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(129, 182, 76, 0.45)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        {/* Graph stroke */}
        <path d={linePath} fill="none" stroke="#81b64c" strokeWidth="1.6" />

        {/* Notable move dots (brilliant / blunder / mistake) */}
        {evaluatedMoves.map((m) => {
          if (
            m.classification !== 'brilliant' &&
            m.classification !== 'blunder' &&
            m.classification !== 'mistake' &&
            m.classification !== 'miss'
          ) {
            return null;
          }
          const cx = xAt(m.index + 1);
          const cy = yAt(m.evalBarWhitePct);
          return (
            <circle
              key={m.index}
              cx={cx}
              cy={cy}
              r={2.8}
              fill={CLASSIFICATION_META[m.classification].color}
              stroke="#1e1c1a"
              strokeWidth="0.9"
            />
          );
        })}

        {/* Active ply marker */}
        <line
          x1={activeX}
          y1="0"
          x2={activeX}
          y2={height}
          stroke="#f7c631"
          strokeWidth="1.5"
        />
        <circle cx={activeX} cy={activeY} r="3.5" fill="#f7c631" stroke="#1e1c1a" strokeWidth="1.2" />
      </svg>
    </div>
  );
};
