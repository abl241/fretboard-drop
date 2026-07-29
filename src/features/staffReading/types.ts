export type StaffReadingMode = "note-hunt" | "rhythm-challenge";

export type StringRule = "exact-string" | "any-allowed-string";

export type GuitarStringId =
  | "low-e"
  | "a"
  | "d"
  | "g"
  | "b"
  | "high-e";

export type PositionPresetId =
  | "first"
  | "second"
  | "third"
  | "fifth"
  | "seventh"
  | "custom";

export type FretRange = {
  start: number;
  end: number;
};

export type PlayBoundarySettings = {
  normalizedX: number;
  snapToFret: boolean;
};

export type NoteSelection = "natural" | "all" | "custom";

export type AccidentalSelection = "none" | "sharps" | "flats" | "both";

export type DurationSelection =
  | "quarter"
  | "eighth"
  | "half"
  | "whole"
  | "mixed";

export type NoteDuration = Exclude<DurationSelection, "mixed">;

export type RhythmTimingJudgement =
  | "perfect"
  | "good"
  | "early"
  | "late"
  | "miss"
  | "wrong-note";

export type RhythmInputJudgement =
  | RhythmTimingJudgement
  | "too-early";

export type PitchClass =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11;

export type PracticeLength = 8 | 12 | 20;

export type PracticeSettings = {
  mode: StaffReadingMode;
  positionPreset: PositionPresetId;
  customRange: FretRange;
  stringRule: StringRule;
  selectedStrings: readonly GuitarStringId[];
  noteSelection: NoteSelection;
  selectedPitchClasses: readonly PitchClass[];
  selectedOctaves: readonly number[];
  accidentals: AccidentalSelection;
  duration: DurationSelection;
  practiceLength: PracticeLength;
  playBoundary: PlayBoundarySettings;
  bpm: number;
  metronomeEnabled: boolean;
  timingFeedbackEnabled: boolean;
};
