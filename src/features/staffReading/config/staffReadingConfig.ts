import type {
  FretRange,
  GuitarStringId,
  NoteDuration,
  PlayBoundarySettings,
  PositionPresetId,
  PracticeLength,
  RhythmInputJudgement,
  RhythmTimingJudgement,
  StaffReadingMode,
} from "../types";

export const SUPPORTED_FRET_RANGE: FretRange = {
  start: 0,
  end: 12,
};

export const POSITION_PRESETS: ReadonlyArray<{
  id: Exclude<PositionPresetId, "custom">;
  label: string;
  shortLabel: string;
  range: FretRange;
}> = [
  { id: "first", label: "First Position", shortLabel: "1st", range: { start: 0, end: 4 } },
  { id: "second", label: "Second Position", shortLabel: "2nd", range: { start: 2, end: 6 } },
  { id: "third", label: "Third Position", shortLabel: "3rd", range: { start: 3, end: 7 } },
  { id: "fifth", label: "Fifth Position", shortLabel: "5th", range: { start: 5, end: 9 } },
  { id: "seventh", label: "Seventh Position", shortLabel: "7th", range: { start: 7, end: 11 } },
];

export const GUITAR_STRINGS: ReadonlyArray<{
  id: GuitarStringId;
  label: string;
  fullLabel: string;
  openMidi: number;
}> = [
  { id: "low-e", label: "E", fullLabel: "low E", openMidi: 40 },
  { id: "a", label: "A", fullLabel: "A", openMidi: 45 },
  { id: "d", label: "D", fullLabel: "D", openMidi: 50 },
  { id: "g", label: "G", fullLabel: "G", openMidi: 55 },
  { id: "b", label: "B", fullLabel: "B", openMidi: 59 },
  { id: "high-e", label: "e", fullLabel: "high e", openMidi: 64 },
];

export const PRACTICE_LENGTH_OPTIONS: readonly PracticeLength[] = [8, 12, 20];

export const NOTE_HUNT_WAVE_SIZE = 4;
export const NOTE_HUNT_START_NORMALIZED_X = 0.96;
export const NOTE_HUNT_NORMALIZED_VELOCITY_PER_SECOND = 0.07;
export const NOTE_HUNT_NOTE_GAP_MS = 260;
export const NOTE_HUNT_WAVE_GAP_MS = 820;

export const RHYTHM_BPM_MIN = 60;
export const RHYTHM_BPM_MAX = 180;
export const RHYTHM_BPM_DEFAULT = 100;

export const RHYTHM_TIMING_WINDOWS_MS = {
  perfect: 60,
  good: 120,
  early: 280,
  late: 280,
} as const;

export const RHYTHM_ENTRY_NORMALIZED_X = 0.08;
export const RHYTHM_FIRST_ONSET_BEATS = 4;
export const RHYTHM_VISUAL_TRAVEL_BEATS = 4;

export const RHYTHM_DURATION_BEATS: Record<NoteDuration, number> = {
  eighth: 0.5,
  quarter: 1,
  half: 2,
  whole: 4,
};

export const RHYTHM_SCORE_BY_JUDGEMENT: Record<
  Exclude<RhythmTimingJudgement, "miss" | "wrong-note">,
  number
> = {
  perfect: 150,
  good: 100,
  early: 40,
  late: 40,
};

export const RHYTHM_COMBO_BONUS = {
  perfect: 15,
  good: 10,
} as const;

export const PLAY_BOUNDARY_LIMITS = {
  min: 0.25,
  max: 0.85,
} as const;

export const DEFAULT_PLAY_BOUNDARY: PlayBoundarySettings = {
  normalizedX: 7 / SUPPORTED_FRET_RANGE.end,
  snapToFret: true,
};

export function clampRhythmBpm(value: number): number {
  if (!Number.isFinite(value)) {
    return RHYTHM_BPM_DEFAULT;
  }

  return Math.min(RHYTHM_BPM_MAX, Math.max(RHYTHM_BPM_MIN, Math.round(value)));
}

export function getRhythmBeatMs(bpm: number): number {
  return 60_000 / clampRhythmBpm(bpm);
}

export function classifyRhythmTiming(
  deltaMs: number,
): Exclude<RhythmInputJudgement, "wrong-note"> {
  if (deltaMs < -RHYTHM_TIMING_WINDOWS_MS.early) {
    return "too-early";
  }

  const absoluteDelta = Math.abs(deltaMs);

  if (absoluteDelta <= RHYTHM_TIMING_WINDOWS_MS.perfect) {
    return "perfect";
  }

  if (absoluteDelta <= RHYTHM_TIMING_WINDOWS_MS.good) {
    return "good";
  }

  if (deltaMs < 0) {
    return "early";
  }

  if (deltaMs <= RHYTHM_TIMING_WINDOWS_MS.late) {
    return "late";
  }

  return "miss";
}

export const MODE_PRESENTATION: Record<
  StaffReadingMode,
  {
    label: string;
    secondaryLabel: string;
    instruction: string;
  }
> = {
  "note-hunt": {
    label: "Note Hunt",
    secondaryLabel: "Pitch Mode",
    instruction: "Play the correct note any time before it reaches the Capture Line.",
  },
  "rhythm-challenge": {
    label: "Rhythm Challenge",
    secondaryLabel: "Rhythm Mode",
    instruction: "Play the note exactly when it reaches the Hit Zone.",
  },
};
