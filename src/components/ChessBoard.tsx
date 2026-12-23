import React, { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { BoardTheme, MoveClassification } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/classifier';
import { ChessPiece } from './ChessPieces';
import { ClassificationIcon } from './ClassificationIcon';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

interface ChessBoardProps {
  fen: string;
  theme: BoardTheme;
  flipped: boolean;
  lastMove: { from: string; to: string } | null;
  badge?: { square: string; classification: MoveClassification } | null;
  arrows: BoardArrow[];
  interactive: boolean;
  onUserMove: (from: string, to: string, promotion?: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareToCoord(sq: string, flipped: boolean): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * 12.5 + 6.25, y: row * 12.5 + 6.25 };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  theme,
  flipped,
  lastMove,
  badge,
  arrows,
  interactive,
  onUserMove,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Map<string, boolean>();
    const map = new Map<string, boolean>();
    try {
      const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
      for (const m of moves) {
        map.set(m.to, Boolean(m.captured));
      }
    } catch {
      // ignore
    }
    return map;
  }, [chess, selectedSquare]);

  // Clear selection if FEN changes externally
  React.useEffect(() => {
    setSelectedSquare(null);
  }, [fen]);

  const kingInCheckSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = board[r][c];
        if (sq && sq.type === 'k' && sq.color === turn) {
          return `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [chess]);

  const boardMatrix = chess.board();

  const handleSquareClick = (sq: string, pieceCode: string | null) => {
    if (!interactive) return;

    if (selectedSquare && legalTargets.has(sq)) {
      const movingPiece = chess.get(selectedSquare as Square);
      const isPromo =
        movingPiece?.type === 'p' &&
        ((movingPiece.color === 'w' && sq[1] === '8') ||
          (movingPiece.color === 'b' && sq[1] === '1'));
      onUserMove(selectedSquare, sq, isPromo ? 'q' : undefined);
      setSelectedSquare(null);
      return;
    }

    if (pieceCode && pieceCode[0] === chess.turn()) {
      setSelectedSquare(selectedSquare === sq ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const renderSquares = [];
  for (let viewRow = 0; viewRow < 8; viewRow++) {
    for (let viewCol = 0; viewCol < 8; viewCol++) {
      const r = flipped ? 7 - viewRow : viewRow;
      const c = flipped ? 7 - viewCol : viewCol;
      const sqName = `${FILES[c]}${RANKS[r]}`;
      const isLight = (r + c) % 2 === 0;
      const isLastMove = lastMove && (lastMove.from === sqName || lastMove.to === sqName);
      const isSelected = selectedSquare === sqName;
      const isCheck = kingInCheckSquare === sqName;

      const bgColor = isSelected
        ? '#f6f669'
        : isLastMove
          ? isLight
            ? theme.highlightLight
            : theme.highlightDark
          : isLight
            ? theme.light
            : theme.dark;

      const pieceObj = boardMatrix[r][c];
      const pieceCode = pieceObj ? `${pieceObj.color}${pieceObj.type.toUpperCase()}` : null;
      const isLegalTarget = legalTargets.has(sqName);
      const isCaptureTarget = legalTargets.get(sqName) === true;

      const showRank = viewCol === 0;
      const showFile = viewRow === 7;
      const coordColor = isLight ? theme.coordLight : theme.coordDark;

      const badgeMeta = badge && badge.square === sqName ? CLASSIFICATION_META[badge.classification] : null;

      renderSquares.push(
        <div
          key={sqName}
          className="square"
          style={{
            backgroundColor: bgColor,
            backgroundImage: isCheck
              ? 'radial-gradient(circle at center, rgba(255,40,40,0.85) 0%, rgba(200,0,0,0.45) 55%, rgba(200,0,0,0) 75%)'
              : undefined,
          }}
          onClick={() => handleSquareClick(sqName, pieceCode)}
          onDragOver={(e) => {
            if (interactive) e.preventDefault();
          }}
          onDrop={(e) => {
            if (!interactive) return;
            e.preventDefault();
            const fromSq = e.dataTransfer.getData('text/plain');
            if (!fromSq || fromSq === sqName) return;
            const movingPiece = chess.get(fromSq as Square);
            if (!movingPiece) return;
            const isPromo =
              movingPiece.type === 'p' &&
              ((movingPiece.color === 'w' && sqName[1] === '8') ||
                (movingPiece.color === 'b' && sqName[1] === '1'));
            onUserMove(fromSq, sqName, isPromo ? 'q' : undefined);
            setSelectedSquare(null);
          }}
        >
          {showRank && (
            <span className="square-coord rank" style={{ color: coordColor }}>
              {RANKS[r]}
            </span>
          )}
          {showFile && (
            <span className="square-coord file" style={{ color: coordColor }}>
              {FILES[c]}
            </span>
          )}

          {pieceCode && (
            <div
              className="square-piece"
              draggable={interactive && pieceCode[0] === chess.turn()}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', sqName);
                setSelectedSquare(sqName);
              }}
            >
              <ChessPiece piece={pieceCode} />
            </div>
          )}

          {isLegalTarget && !isCaptureTarget && <div className="legal-dot" />}
          {isLegalTarget && isCaptureTarget && <div className="legal-ring" />}

          {badgeMeta && (
            <div
              className="board-badge"
              title={badgeMeta.label}
            >
              <ClassificationIcon classification={badge!.classification} size={24} withBorder />
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div className="board-wrapper">
      <div className="board-grid">{renderSquares}</div>

      {/* SVG Arrows Overlay */}
      <svg className="board-arrows-svg" viewBox="0 0 100 100">
        <defs>
          {arrows.map((a, idx) => (
            <marker
              key={`m-${idx}`}
              id={`arrow-head-${idx}`}
              markerWidth="3.2"
              markerHeight="3.2"
              refX="1.8"
              refY="1.6"
              orient="auto"
            >
              <path d="M0,0 L3.2,1.6 L0,3.2 Z" fill={a.color} />
            </marker>
          ))}
        </defs>
        {arrows.map((a, idx) => {
          const from = squareToCoord(a.from, flipped);
          const to = squareToCoord(a.to, flipped);
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const len = Math.hypot(dx, dy) || 1;
          const shrinkEnd = 3.2;
          const x2 = to.x - (dx / len) * shrinkEnd;
          const y2 = to.y - (dy / len) * shrinkEnd;
          return (
            <line
              key={`a-${idx}`}
              x1={from.x}
              y1={from.y}
              x2={x2}
              y2={y2}
              stroke={a.color}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeOpacity="0.88"
              markerEnd={`url(#arrow-head-${idx})`}
            />
          );
        })}
      </svg>
    </div>
  );
};
