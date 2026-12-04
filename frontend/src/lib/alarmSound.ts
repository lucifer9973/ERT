const MUTE_KEY = "ert:alarm-muted";

let audioCtx: AudioContext | null = null;
let osc: OscillatorNode | null = null;
let gain: GainNode | null = null;
let phaseTimer: number | null = null;
let highPhase = false;

export function isAlarmMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAlarmMuted(muted: boolean) {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Storage unavailable — mute still applies for this session.
  }
  if (muted) stopAlarmSound();
}

function ensureContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
    gain = audioCtx.createGain();
    gain.gain.value = 0.12;
    gain.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}

/** Call from any user gesture so the AudioContext is allowed to start. */
export function unlockAlarmAudio() {
  ensureContext();
}

function setTone(frequency: number) {
  if (osc && audioCtx) {
    osc.frequency.setTargetAtTime(frequency, audioCtx.currentTime, 0.02);
  }
}

/** Starts a two-tone siren loop. Safe to call repeatedly — no-ops if already playing. */
export function startAlarmSound() {
  if (isAlarmMuted()) return;
  const ctx = ensureContext();
  if (!ctx || !gain || osc) return;

  osc = ctx.createOscillator();
  osc.type = "square";
  osc.frequency.value = 620;
  osc.connect(gain);
  osc.start();

  highPhase = false;
  phaseTimer = window.setInterval(() => {
    highPhase = !highPhase;
    setTone(highPhase ? 880 : 620);
  }, 420);
}

export function stopAlarmSound() {
  if (phaseTimer !== null) {
    window.clearInterval(phaseTimer);
    phaseTimer = null;
  }
  if (osc) {
    try {
      osc.stop();
    } catch {
      // Already stopped.
    }
    osc.disconnect();
    osc = null;
  }
}
