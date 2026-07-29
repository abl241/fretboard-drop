import { describe, expect, it } from "vitest";
import {
  RHYTHM_ENTRY_NORMALIZED_X,
} from "./config/staffReadingConfig";
import { createRhythmTimeline } from "./noteHuntGame";
import type { NoteHuntNote } from "./noteHuntModel";
import {
  getRhythmVisualNormalizedX,
  getVisibleRhythmNotes,
} from "./rhythmVisualProjection";
import type { NoteDuration } from "./types";

function createNote(
  index: number,
  duration: NoteDuration,
): NoteHuntNote {
  return {
    id: `visual-note-${index}`,
    midi: 40 + index,
    pitchClass: ((40 + index) % 12) as NoteHuntNote["pitchClass"],
    noteName: `Visual ${index + 1}`,
    octave: 2,
    staffStep: -16 + index,
    accidentalGlyph: null,
    duration,
    sourceStringId: "low-e",
    sourceFret: index,
    acceptedPositions: [{ stringId: "low-e", fret: index }],
  };
}

function project(
  notes: readonly NoteHuntNote[],
  currentTime: number,
  activeNoteId: string | null = notes[0]?.id ?? null,
) {
  return getVisibleRhythmNotes({
    notes,
    timeline: createRhythmTimeline(notes, 120, 4000),
    firstUnresolvedIndex: 0,
    activeNoteId,
    currentTime,
    hitZoneNormalizedX: 0.58,
  });
}

describe("Rhythm visual projection", () => {
  it("uses one fixed entry X for eighth, quarter, half, and whole notes", () => {
    const notes = (["eighth", "quarter", "half", "whole"] as const).map(
      (duration, index) => createNote(index, duration),
    );
    const timeline = createRhythmTimeline(notes, 120, 4000);

    for (const [noteIndex, timelineEntry] of timeline.entries()) {
      const visualNote = getVisibleRhythmNotes({
        notes,
        timeline,
        firstUnresolvedIndex: noteIndex,
        activeNoteId: notes[noteIndex].id,
        currentTime: timelineEntry.visualStartsAt,
        hitZoneNormalizedX: 0.58,
      }).find((candidate) => candidate.noteIndex === noteIndex);

      expect(visualNote?.normalizedX).toBe(RHYTHM_ENTRY_NORMALIZED_X);
    }
  });

  it("places every notehead at the Hit Zone on its scheduled onset", () => {
    const notes = [
      createNote(0, "eighth"),
      createNote(1, "quarter"),
      createNote(2, "half"),
      createNote(3, "whole"),
    ];
    const timeline = createRhythmTimeline(notes, 120, 4000);

    for (const timelineEntry of timeline) {
      expect(
        getRhythmVisualNormalizedX(
          timelineEntry,
          timelineEntry.scheduledOnset,
          0.58,
        ),
      ).toBeCloseTo(0.58, 10);
    }
  });

  it("returns the active note and naturally overlapping upcoming notes", () => {
    const notes = [
      createNote(0, "quarter"),
      createNote(1, "quarter"),
      createNote(2, "quarter"),
      createNote(3, "quarter"),
    ];
    const visibleNotes = project(notes, 5000);

    expect(visibleNotes.map((visualNote) => visualNote.note.id)).toEqual([
      "visual-note-0",
      "visual-note-1",
      "visual-note-2",
    ]);
    expect(visibleNotes[0].isActive).toBe(true);
    expect(visibleNotes.slice(1).every((note) => !note.isActive)).toBe(true);
  });

  it("spaces eighth-note onsets closer than quarter-note onsets", () => {
    const eighthNotes = [
      createNote(0, "eighth"),
      createNote(1, "eighth"),
    ];
    const quarterNotes = [
      createNote(0, "quarter"),
      createNote(1, "quarter"),
    ];
    const eighthVisuals = project(eighthNotes, 5500);
    const quarterVisuals = project(quarterNotes, 5500);
    const eighthGap = Math.abs(
      eighthVisuals[0].normalizedX - eighthVisuals[1].normalizedX,
    );
    const quarterGap = Math.abs(
      quarterVisuals[0].normalizedX - quarterVisuals[1].normalizedX,
    );

    expect(eighthGap).toBeLessThan(quarterGap);
  });

  it("starts the first note at the entry point exactly when Play begins", () => {
    const notes = [createNote(0, "quarter")];
    const runStartedAt = 4000;
    const timeline = createRhythmTimeline(notes, 120, runStartedAt);
    const visibleNotes = project(notes, runStartedAt);

    expect(timeline[0].visualStartsAt).toBe(runStartedAt);
    expect(visibleNotes[0].normalizedX).toBe(RHYTHM_ENTRY_NORMALIZED_X);
  });
});
