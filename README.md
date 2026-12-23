# ChessReview — Free Stockfish 19 Game Analyzer

A local, Chess.com-style Game Review and analysis tool powered by **Stockfish 19 WASM** running directly in your browser.

## Features

- **Stockfish 19 WASM Engine:** Switch between `SF19 Lite` (fast) and `SF19 Full NNUE` with selectable search depths (`Fast D10`, `Balanced D12`, `Deep D15`, `Ultra D18`).
- **Chess.com-Style Game Review:**
  - **CAPS2-Style Accuracy & Estimated Rating** for White and Black
  - **10 Move Quality Classifications** (`Brilliant`, `Great`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`) with custom vector badges
  - **Tactical Coach Commentary** detecting forks, hanging pieces, mate threats, missed wins, and stronger moves
  - **Full 3,865-Line ECO Opening Book** (`A00`–`E99`)
- **Top 3 Best Moves & 0–100 Winning Meter:**
  - Shows the top 3 engine candidate moves from any position, with centipawn/mate evals, PV continuations, and a `0 → 100` winning rating bar
  - Hover candidate moves to preview arrows, click moves to play variations live, or toggle Top-3 colored arrows on the board
- **Direct Chess.com Import & PGN Support:**
  - Pre-configured for `Pandiya8297` (unlockable for any username) with newest-first sorting and Win/Loss/Draw tags
  - Supports pasting any PGN or exploring classic master games

## Quick Start

```bash
npm install
npm run dev
```

`npm install` automatically runs `postinstall` to copy the Stockfish 19 WebAssembly binaries from `node_modules/stockfish/bin` into `public/stockfish/`.
