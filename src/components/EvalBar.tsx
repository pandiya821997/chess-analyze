import React from 'react';
import { formatEval, scoreToWhiteWinPct } from '../utils/classifier';

interface EvalBarProps {
  scoreCp: number | null;
  scoreMate: number | null;
  flipped: boolean;
}

export const EvalBar: React.FC<EvalBarProps> = ({ scoreCp, scoreMate, flipped }) => {
  const whitePct = scoreToWhiteWinPct(scoreCp, scoreMate);
  const label = formatEval(scoreCp, scoreMate);
  const whiteAdvantage = (scoreMate !== null ? scoreMate >= 0 : (scoreCp ?? 0) >= 0);

  // When not flipped: White is at the bottom, Black at top
  // When flipped: Black is at the bottom, White at top
  const labelAtTop = flipped ? whiteAdvantage : !whiteAdvantage;
  const labelColor = whiteAdvantage ? '#1f1d1b' : '#f2f0ec';

  return (
    <div className="eval-bar" title={`Evaluation: ${label}`}>
      <div
        className={`eval-bar-fill ${flipped ? 'top' : 'bottom'}`}
        style={{ height: `${Math.max(3, Math.min(97, whitePct))}%` }}
      />
      <div
        className={`eval-bar-label ${labelAtTop ? 'top' : 'bottom'}`}
        style={{ color: labelColor }}
      >
        {label.replace('+', '')}
      </div>
    </div>
  );
};
