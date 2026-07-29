import { describe, expect, it } from "vitest";
import {
  generateNoteHuntSequence,
  getEligibleNoteHuntTargets,
  isNoteHuntInputCorrect,
} from "./noteHuntModel";
import type { PracticeSettings } from "./types";
import { DEFAULT_PLAY_BOUNDARY } from "./config/staffReadingConfig";

const BASE_SETTINGS: PracticeSettings = {
  mode: "note-hunt",
  positionPreset: "custom",
  customRange: { start: 0, end: 5 },
  stringRule: "exact-string",
  selectedStrings: ["low-e", "a"],
  noteSelection: "natural",
  selectedPitchClasses: [0, 2, 4, 5, 7, 9, 11],
  selectedOctaves: [2, 3],
  accidentals: "none",
  duration: "quarter",
  practiceLength: 8,
  playBoundary: DEFAULT_PLAY_BOUNDARY,
  bpm: 100,
  metronomeEnabled: false,
  timingFeedbackEnabled: true,
};

describe("Note Hunt note generation", () => {
  it("only generates playable notes from the selected strings, range, and octaves", () => {
    const settings: PracticeSettings = {
      ...BASE_SETTINGS,
      selectedStrings: ["low-e"],
      selectedOctaves: [2],
    };
    const notes = generateNoteHuntSequence(
      settings,
      { start: 0, end: 4 },
      () => 0,
    );

    expect(notes).toHaveLength(8);
    expect(
      notes.every(
        (note) =>
          note.sourceStringId === "low-e" &&
          note.sourceFret >= 0 &&
          note.sourceFret <= 4 &&
          note.octave === 2,
      ),
    ).toBe(true);
  });

  it("keeps Exact String answers tied to one position", () => {
    const targets = getEligibleNoteHuntTargets(
      BASE_SETTINGS,
      BASE_SETTINGS.customRange,
    );
    const target = targets.find(
      (candidate) =>
        candidate.sourceStringId === "low-e" && candidate.sourceFret === 0,
    );

    expect(target?.acceptedPositions).toEqual([
      { stringId: "low-e", fret: 0 },
    ]);
    expect(
      target &&
        isNoteHuntInputCorrect(
          { ...target, id: "exact" },
          { stringId: "a", fret: 0 },
        ),
    ).toBe(false);
  });

  it("accepts every enabled in-range position for the same pitch in Any Allowed String mode", () => {
    const settings: PracticeSettings = {
      ...BASE_SETTINGS,
      stringRule: "any-allowed-string",
    };
    const targets = getEligibleNoteHuntTargets(
      settings,
      settings.customRange,
    );
    const a2 = targets.find((target) => target.midi === 45);

    expect(a2?.acceptedPositions).toEqual([
      { stringId: "low-e", fret: 5 },
      { stringId: "a", fret: 0 },
    ]);
    expect(
      a2 &&
        isNoteHuntInputCorrect(
          { ...a2, id: "any" },
          { stringId: "a", fret: 0 },
        ),
    ).toBe(true);
  });

  it("honors custom notes, accidental availability, spelling, and duration", () => {
    const settings: PracticeSettings = {
      ...BASE_SETTINGS,
      selectedStrings: ["a"],
      selectedOctaves: [3],
      noteSelection: "custom",
      selectedPitchClasses: [1],
      accidentals: "flats",
      duration: "half",
    };
    const notes = generateNoteHuntSequence(
      settings,
      { start: 4, end: 4 },
      () => 0,
    );

    expect(notes).toHaveLength(8);
    expect(notes[0]).toMatchObject({
      pitchClass: 1,
      noteName: "D♭3",
      accidentalGlyph: "♭",
      sourceStringId: "a",
      sourceFret: 4,
      duration: "half",
    });
    expect(
      getEligibleNoteHuntTargets(
        { ...settings, accidentals: "none" },
        { start: 4, end: 4 },
      ),
    ).toEqual([]);
  });
});
