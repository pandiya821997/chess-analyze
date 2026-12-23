// Lightweight Web Audio API chess sound synthesizer (zero external audio files needed)
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'blunder';

export function playChessSound(kind: SoundKind, enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const playTone = (freq: number, endFreq: number, duration: number, volume: number, type: OscillatorType = 'triangle', delay = 0) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + duration);
    gain.gain.setValueAtTime(volume, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + duration + 0.01);
  };

  switch (kind) {
    case 'move':
      playTone(320, 140, 0.06, 0.14, 'triangle');
      break;
    case 'capture':
      playTone(220, 80, 0.09, 0.22, 'square');
      playTone(480, 180, 0.05, 0.1, 'triangle', 0.01);
      break;
    case 'castle':
      playTone(300, 150, 0.06, 0.14, 'triangle', 0);
      playTone(360, 170, 0.06, 0.14, 'triangle', 0.08);
      break;
    case 'check':
      playTone(620, 420, 0.12, 0.16, 'sine', 0);
      playTone(460, 320, 0.1, 0.12, 'triangle', 0.04);
      break;
    case 'promote':
      playTone(440, 660, 0.12, 0.15, 'sine', 0);
      playTone(660, 880, 0.15, 0.14, 'sine', 0.08);
      break;
    case 'blunder':
      playTone(240, 150, 0.14, 0.12, 'sawtooth', 0);
      playTone(180, 110, 0.18, 0.1, 'sawtooth', 0.09);
      break;
  }
}
