import { getRhythmBeatMs } from "./config/staffReadingConfig";

type AudioContextConstructor = new () => AudioContext;

let audioContext: AudioContext | null = null;
let timerId: ReturnType<typeof setTimeout> | null = null;
let generation = 0;
let beatIndex = 0;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }

  return (
    window.AudioContext ??
    (
      window as typeof window & {
        webkitAudioContext?: AudioContextConstructor;
      }
    ).webkitAudioContext ??
    null
  );
}

function playClick(): void {
  if (!audioContext || audioContext.state !== "running") {
    return;
  }

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  const isMeasureStart = beatIndex % 4 === 0;

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(isMeasureStart ? 1_260 : 920, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.05);
  beatIndex += 1;
}

export async function prepareRhythmMetronome(): Promise<boolean> {
  try {
    const AudioContextClass = getAudioContextConstructor();

    if (!AudioContextClass) {
      return false;
    }

    audioContext ??= new AudioContextClass();

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    return audioContext.state === "running";
  } catch {
    return false;
  }
}

export function startRhythmMetronome(
  bpm: number,
  runStartedAt: number = performance.now(),
): void {
  stopRhythmMetronome();

  if (!audioContext || audioContext.state !== "running") {
    return;
  }

  const activeGeneration = generation;
  const beatMs = getRhythmBeatMs(bpm);
  const elapsedMs = Math.max(0, performance.now() - runStartedAt);
  beatIndex = Math.floor(elapsedMs / beatMs);

  const scheduleNextClick = () => {
    if (generation !== activeGeneration) {
      return;
    }

    const elapsedBeats = Math.floor(
      Math.max(0, performance.now() - runStartedAt) / beatMs,
    );
    const nextBeat = Math.max(beatIndex, elapsedBeats + 1);
    const nextBeatAt = runStartedAt + nextBeat * beatMs;
    timerId = setTimeout(() => {
      if (generation !== activeGeneration) {
        return;
      }

      beatIndex = nextBeat;
      playClick();
      scheduleNextClick();
    }, Math.max(0, nextBeatAt - performance.now()));
  };

  playClick();
  scheduleNextClick();
}

export function stopRhythmMetronome(): void {
  generation += 1;

  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

export async function resetRhythmMetronomeForTests(): Promise<void> {
  stopRhythmMetronome();
  beatIndex = 0;

  if (audioContext) {
    await audioContext.close();
    audioContext = null;
  }
}
