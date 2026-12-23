import React, { useCallback, useEffect, useState } from 'react';
import { X, Search, FileText, Sparkles, Loader2, ExternalLink, Lock, Unlock, RefreshCw } from 'lucide-react';
import type { ChessComGame } from '../types/chess';
import {
  fetchChessComArchives,
  fetchChessComGamesFromArchive,
  formatArchiveLabel,
  SEALED_USERNAME,
} from '../utils/chessComApi';
import { SAMPLE_GAMES } from '../data/sampleGames';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadPgn: (pgn: string, autoReview: boolean) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({ isOpen, onClose, onLoadPgn }) => {
  const [tab, setTab] = useState<'chesscom' | 'pgn' | 'samples'>('chesscom');
  const [username, setUsername] = useState(SEALED_USERNAME);
  const [usernameLocked, setUsernameLocked] = useState(true);
  const [archives, setArchives] = useState<string[]>([]);
  const [selectedArchive, setSelectedArchive] = useState('');
  const [games, setGames] = useState<ChessComGame[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pgnText, setPgnText] = useState('');

  const loadGamesForUser = useCallback(async (targetUser: string) => {
    setError(null);
    setLoading(true);
    setGames([]);
    try {
      const list = await fetchChessComArchives(targetUser);
      if (list.length === 0) {
        setError(`No game archives found for "${targetUser}".`);
        setArchives([]);
        return;
      }
      setArchives(list);
      setSelectedArchive(list[0]);
      const recent = await fetchChessComGamesFromArchive(list[0]);
      setGames(recent.slice(0, 50));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load games from Chess.com.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Automatically fetch sealed Pandiya8297 recent games whenever modal opens
  useEffect(() => {
    if (isOpen && tab === 'chesscom') {
      loadGamesForUser(SEALED_USERNAME);
      setUsername(SEALED_USERNAME);
      setUsernameLocked(true);
    }
  }, [isOpen, tab, loadGamesForUser]);

  if (!isOpen) return null;

  const handleFetchUser = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await loadGamesForUser(username);
  };

  const handleSelectArchive = async (url: string) => {
    setSelectedArchive(url);
    setError(null);
    setLoading(true);
    try {
      const list = await fetchChessComGamesFromArchive(url);
      setGames(list.slice(0, 50));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load archive.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitPgn = () => {
    setError(null);
    if (!pgnText.trim()) {
      setError('Paste a PGN first.');
      return;
    }
    try {
      onLoadPgn(pgnText, true);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PGN format.');
    }
  };

  const normalizedUser = username.trim().toLowerCase();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Import Game to Analyze</h2>
          <button className="btn-icon" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            className={`btn ${tab === 'chesscom' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('chesscom')}
          >
            <Search size={14} /> {SEALED_USERNAME} Games
          </button>
          <button
            className={`btn ${tab === 'pgn' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('pgn')}
          >
            <FileText size={14} /> Paste PGN
          </button>
          <button
            className={`btn ${tab === 'samples' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('samples')}
          >
            <Sparkles size={14} /> Classics
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}

          {tab === 'chesscom' && (
            <>
              <form onSubmit={handleFetchUser} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    className="field-input"
                    value={username}
                    readOnly={usernameLocked}
                    style={{
                      paddingLeft: 32,
                      opacity: usernameLocked ? 0.9 : 1,
                      borderColor: usernameLocked ? 'rgba(129, 182, 76, 0.45)' : undefined,
                    }}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Chess.com username"
                  />
                  <Lock
                    size={13}
                    color={usernameLocked ? '#81b64c' : '#8b8882'}
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                  />
                </div>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    if (usernameLocked) {
                      setUsernameLocked(false);
                    } else {
                      setUsername(SEALED_USERNAME);
                      setUsernameLocked(true);
                      loadGamesForUser(SEALED_USERNAME);
                    }
                  }}
                  title={usernameLocked ? 'Unlock to search another player' : `Re-seal to ${SEALED_USERNAME}`}
                >
                  {usernameLocked ? <Unlock size={14} /> : <Lock size={14} />}
                </button>

                <button className="btn btn-primary" type="submit" disabled={loading || !username.trim()}>
                  {loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={14} />}
                  {loading ? 'Loading' : 'Refresh'}
                </button>
              </form>

              {archives.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                    <span style={{ fontSize: 12, color: '#8b8882', whiteSpace: 'nowrap' }}>Month:</span>
                    <select
                      className="field-select"
                      value={selectedArchive}
                      onChange={(e) => handleSelectArchive(e.target.value)}
                    >
                      {archives.slice(0, 24).map((url) => (
                        <option key={url} value={url}>
                          {formatArchiveLabel(url)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span style={{ fontSize: 11.5, color: '#8b8882', whiteSpace: 'nowrap' }}>
                    Newest first ({games.length})
                  </span>
                </div>
              )}

              {loading && (
                <div style={{ textAlign: 'center', padding: 24, color: '#bab7b2', fontSize: 13 }}>
                  Loading recent games for <strong>{username}</strong> from Chess.com...
                </div>
              )}

              {!loading && games.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {games.map((g, idx) => {
                    const isWhite = g.white.username.toLowerCase() === normalizedUser;
                    const isBlack = g.black.username.toLowerCase() === normalizedUser;
                    const userSide = isWhite ? g.white : isBlack ? g.black : null;
                    const userWon = userSide?.result === 'win';
                    const isDraw = g.white.result !== 'win' && g.black.result !== 'win';
                    const outcomeLabel = userSide
                      ? userWon
                        ? 'WIN'
                        : isDraw
                          ? 'DRAW'
                          : 'LOSS'
                      : g.white.result === 'win'
                        ? '1-0'
                        : g.black.result === 'win'
                          ? '0-1'
                          : '½-½';
                    const outcomeColor = userSide
                      ? userWon
                        ? '#81b64c'
                        : isDraw
                          ? '#8b8882'
                          : '#ca3431'
                      : '#8b8882';
                    const date = new Date(g.end_time * 1000).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <button
                        key={g.url}
                        className="game-list-item"
                        onClick={() => {
                          onLoadPgn(g.pgn, true);
                          onClose();
                        }}
                      >
                        <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 800,
                              padding: '3px 6px',
                              borderRadius: 4,
                              backgroundColor: outcomeColor,
                              color: '#fff',
                              minWidth: 42,
                              textAlign: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {outcomeLabel}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                display: 'flex',
                                gap: 5,
                                alignItems: 'center',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span style={{ color: isWhite ? '#a4d96c' : undefined }}>
                                {g.white.username}
                              </span>
                              <span style={{ color: '#8b8882', fontWeight: 500 }}>({g.white.rating})</span>
                              <span style={{ color: '#8b8882' }}>vs</span>
                              <span style={{ color: isBlack ? '#a4d96c' : undefined }}>
                                {g.black.username}
                              </span>
                              <span style={{ color: '#8b8882', fontWeight: 500 }}>({g.black.rating})</span>
                            </div>
                            <div style={{ fontSize: 11.5, color: '#8b8882', marginTop: 2, display: 'flex', gap: 8 }}>
                              <span style={{ textTransform: 'capitalize' }}>{g.time_class}</span>
                              <span>•</span>
                              <span>{date}</span>
                              {idx === 0 && (
                                <>
                                  <span>•</span>
                                  <span style={{ color: '#a4d96c', fontWeight: 700 }}>Latest</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="btn btn-secondary" style={{ fontSize: 11.5, padding: '4px 9px', flexShrink: 0 }}>
                          Review
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'pgn' && (
            <>
              <textarea
                className="field-textarea"
                placeholder={`Paste PGN here...\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ...`}
                value={pgnText}
                onChange={(e) => setPgnText(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: '#8b8882', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ExternalLink size={12} /> Copy PGN from Chess.com → Share → PGN
                </span>
                <button className="btn btn-primary" onClick={handleSubmitPgn}>
                  Load &amp; Review Game
                </button>
              </div>
            </>
          )}

          {tab === 'samples' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {SAMPLE_GAMES.map((s) => (
                <button
                  key={s.id}
                  className="game-list-item"
                  onClick={() => {
                    onLoadPgn(s.pgn, true);
                    onClose();
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{s.title}</div>
                    <div style={{ fontSize: 12, color: '#8b8882', marginTop: 2 }}>{s.subtitle}</div>
                  </div>
                  <span className="btn btn-primary" style={{ fontSize: 12, padding: '5px 10px' }}>
                    Analyze
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
