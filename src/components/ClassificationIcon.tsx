import React from 'react';
import type { MoveClassification } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/classifier';

interface ClassificationIconProps {
  classification: MoveClassification;
  size?: number;
  className?: string;
  withBorder?: boolean;
}

export const ClassificationIcon: React.FC<ClassificationIconProps> = ({
  classification,
  size = 20,
  className,
  withBorder = false,
}) => {
  const meta = CLASSIFICATION_META[classification];

  const renderGlyph = () => {
    switch (classification) {
      case 'brilliant':
        return (
          <text
            x="12"
            y="16.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="13.5"
            fontWeight="900"
            fontFamily="Inter, system-ui, sans-serif"
            letterSpacing="-0.8"
          >
            !!
          </text>
        );
      case 'great':
        return (
          <text
            x="12"
            y="17"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="15"
            fontWeight="900"
            fontFamily="Inter, system-ui, sans-serif"
          >
            !
          </text>
        );
      case 'best':
        return (
          <path
            d="M12 4.6l2.15 4.36 4.81.7-3.48 3.39.82 4.79L12 15.58l-4.3 2.26.82-4.79L5.04 9.66l4.81-.7L12 4.6z"
            fill="#ffffff"
          />
        );
      case 'excellent':
        return (
          <path
            d="M7.5 11.2H5.6a.9.9 0 0 0-.9.9v5.3a.9.9 0 0 0 .9.9h1.9v-7.1zm1.4 7.1h5.6c.7 0 1.3-.43 1.54-1.08l1.2-3.45c.28-.8-.31-1.64-1.16-1.64h-3.15l.47-2.46c.1-.52-.12-1.05-.56-1.35l-.66-.44-3.32 3.55v6.87h.04z"
            fill="#ffffff"
          />
        );
      case 'good':
        return (
          <path
            d="M9.8 16.4l-3.9-3.9 1.6-1.6 2.3 2.3 6.2-6.2 1.6 1.6-7.8 7.8z"
            fill="#ffffff"
          />
        );
      case 'book':
        return (
          <path
            d="M11.3 7.3C9.9 6.6 7.8 6.4 6 6.8a.8.8 0 0 0-.6.78v8.45c0 .5.45.87.94.77 1.65-.33 3.6-.15 4.96.52V7.3zm1.4 0v10.02c1.36-.67 3.31-.85 4.96-.52.49.1.94-.27.94-.77V7.58a.8.8 0 0 0-.6-.78c-1.8-.4-3.9-.2-5.3.5z"
            fill="#ffffff"
          />
        );
      case 'inaccuracy':
        return (
          <text
            x="12"
            y="16.3"
            textAnchor="middle"
            fill="#ffffff"
            stroke="rgba(0,0,0,0.22)"
            strokeWidth="0.4"
            fontSize="12.5"
            fontWeight="900"
            fontFamily="Inter, system-ui, sans-serif"
            letterSpacing="-0.7"
          >
            ?!
          </text>
        );
      case 'mistake':
        return (
          <text
            x="12"
            y="16.8"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="15"
            fontWeight="900"
            fontFamily="Inter, system-ui, sans-serif"
          >
            ?
          </text>
        );
      case 'miss':
        return (
          <path
            d="M16.2 9.2L14.8 7.8 12 10.6 9.2 7.8 7.8 9.2 10.6 12 7.8 14.8 9.2 16.2 12 13.4 14.8 16.2 16.2 14.8 13.4 12z"
            fill="#ffffff"
          />
        );
      case 'blunder':
        return (
          <text
            x="12"
            y="16.3"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="12.5"
            fontWeight="900"
            fontFamily="Inter, system-ui, sans-serif"
            letterSpacing="-0.8"
          >
            ??
          </text>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      aria-label={meta.label}
      style={{
        display: 'block',
        flexShrink: 0,
        filter: withBorder ? 'drop-shadow(0 2px 5px rgba(0,0,0,0.5))' : undefined,
      }}
    >
      <circle
        cx="12"
        cy="12"
        r={withBorder ? 10.6 : 11.4}
        fill={meta.bgColor}
        stroke={withBorder ? '#211f1d' : 'rgba(0,0,0,0.18)'}
        strokeWidth={withBorder ? 1.8 : 0.8}
      />
      {renderGlyph()}
    </svg>
  );
};
