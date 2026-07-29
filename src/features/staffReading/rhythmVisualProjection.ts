import {
  RHYTHM_ENTRY_NORMALIZED_X,
  RHYTHM_TIMING_WINDOWS_MS,
} from "./config/staffReadingConfig";
import type { RhythmTimelineEntry } from "./noteHuntGame";
import type { NoteHuntNote } from "./noteHuntModel";

export type RhythmVisualNote = Readonly<{
  note: NoteHuntNote;
  noteIndex: number;
  normalizedX: number;
  isActive: boolean;
}>;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getRhythmVisualNormalizedX(
  timelineEntry: RhythmTimelineEntry,
  currentTime: number,
  hitZoneNormalizedX: number,
) {
  const travelDuration =
    timelineEntry.scheduledOnset - timelineEntry.visualStartsAt;
  if (travelDuration <= 0) {
    return hitZoneNormalizedX;
  }

  const maximumProgress =
    1 + RHYTHM_TIMING_WINDOWS_MS.late / travelDuration;
  const progress = clamp(
    (currentTime - timelineEntry.visualStartsAt) / travelDuration,
    0,
    maximumProgress,
  );

  return (
    RHYTHM_ENTRY_NORMALIZED_X +
    progress * (hitZoneNormalizedX - RHYTHM_ENTRY_NORMALIZED_X)
  );
}

export function getVisibleRhythmNotes({
  notes,
  timeline,
  firstUnresolvedIndex,
  activeNoteId,
  currentTime,
  hitZoneNormalizedX,
}: {
  notes: readonly NoteHuntNote[];
  timeline: readonly RhythmTimelineEntry[];
  firstUnresolvedIndex: number;
  activeNoteId: string | null;
  currentTime: number;
  hitZoneNormalizedX: number;
}): readonly RhythmVisualNote[] {
  const visibleNotes: RhythmVisualNote[] = [];

  for (
    let noteIndex = Math.max(0, firstUnresolvedIndex);
    noteIndex < notes.length;
    noteIndex += 1
  ) {
    const note = notes[noteIndex];
    const timelineEntry = timeline[noteIndex];
    if (!timelineEntry || timelineEntry.noteId !== note.id) {
      continue;
    }

    if (currentTime < timelineEntry.visualStartsAt) {
      continue;
    }

    if (
      currentTime >
      timelineEntry.scheduledOnset + RHYTHM_TIMING_WINDOWS_MS.late
    ) {
      continue;
    }

    visibleNotes.push({
      note,
      noteIndex,
      normalizedX: getRhythmVisualNormalizedX(
        timelineEntry,
        currentTime,
        hitZoneNormalizedX,
      ),
      isActive: note.id === activeNoteId,
    });
  }

  return visibleNotes;
}
