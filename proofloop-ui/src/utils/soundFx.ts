type SoundKind = 'click' | 'discover' | 'exec' | 'heal' | 'skip' | 'verified' | 'refuted' | 'partial' | 'unverified';

let cachedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!cachedCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    cachedCtx = new AudioCtor();
  }
  if (cachedCtx.state === 'suspended') {
    void cachedCtx.resume().catch(() => {});
  }
  return cachedCtx;
}

function playBeep(freq: number, duration: number, type: OscillatorType, gainPeak: number, delay = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // Ignore autoplay errors silently
  }
}

export function playSound(kind: SoundKind, enabled: boolean): void {
  if (!enabled) return;
  switch (kind) {
    case 'click':
      playBeep(520, 0.05, 'triangle', 0.03);
      break;
    case 'discover':
      playBeep(660, 0.09, 'sine', 0.035);
      playBeep(880, 0.1, 'sine', 0.028, 0.06);
      break;
    case 'exec':
      playBeep(490, 0.07, 'triangle', 0.03);
      break;
    case 'heal':
      playBeep(440, 0.08, 'sawtooth', 0.022);
      playBeep(660, 0.12, 'triangle', 0.035, 0.07);
      break;
    case 'skip':
      playBeep(310, 0.08, 'sine', 0.022);
      break;
    case 'verified':
      playBeep(523.25, 0.18, 'triangle', 0.045, 0);
      playBeep(659.25, 0.2, 'triangle', 0.045, 0.08);
      playBeep(783.99, 0.34, 'sine', 0.05, 0.16);
      break;
    case 'refuted':
      playBeep(220, 0.16, 'sawtooth', 0.032, 0);
      playBeep(174.61, 0.28, 'triangle', 0.045, 0.11);
      break;
    case 'partial':
      playBeep(440, 0.15, 'triangle', 0.035, 0);
      playBeep(554.37, 0.2, 'sine', 0.035, 0.09);
      break;
    case 'unverified':
      playBeep(330, 0.14, 'sine', 0.03, 0);
      break;
  }
}