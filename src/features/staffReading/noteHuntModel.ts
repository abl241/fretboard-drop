import { GUITAR_STRINGS } from "./config/staffReadingConfig";
import type {
  AccidentalSelection,
  FretRange,
  GuitarStringId,
  NoteDuration,
  PitchClass,
  PracticeSettings,
} from "./types";

const NATURAL_PITCH_CLASSES: readonly PitchClass[] = [0, 2, 4, 5, 7, 9, 11];
const ALL_PITCH_CLASSES: readonly PitchClass[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
];
const MIXED_DURATIONS: readonly NoteDuration[] = [
  "quarter",
  "eighth",
  "half",
  "whole",
];

type PitchSpelling = {
  letter: "C" | "D" | "E" | "F" | "G" | "A" | "B";
  letterIndex: number;
  accidentalGlyph: "♯" | "♭" | null;
};

const SHARP_SPELLINGS: readonly PitchSpelling[] = [
  { letter: "C", letterIndex: 0, accidentalGlyph: null },
  { letter: "C", letterIndex: 0, accidentalGlyph: "♯" },
  { letter: "D", letterIndex: 1, accidentalGlyph: null },
  { letter: "D", letterIndex: 1, accidentalGlyph: "♯" },
  { letter: "E", letterIndex: 2, accidentalGlyph: null },
  { letter: "F", letterIndex: 3, accidentalGlyph: null },
  { letter: "F", letterIndex: 3, accidentalGlyph: "♯" },
  { letter: "G", letterIndex: 4, accidentalGlyph: null },
  { letter: "G", letterIndex: 4, accidentalGlyph: "♯" },
  { letter: "A", letterIndex: 5, accidentalGlyph: null },
  { letter: "A", letterIndex: 5, accidentalGlyph: "♯" },
  { letter: "B", letterIndex: 6, accidentalGlyph: null },
];

const FLAT_SPELLINGS: readonly PitchSpelling[] = [
  { letter: "C", letterIndex: 0, accidentalGlyph: null },
  { letter: "D", letterIndex: 1, accidentalGlyph: "♭" },
  { letter: "D", letterIndex: 1, accidentalGlyph: null },
  { letter: "E", letterIndex: 2, accidentalGlyph: "♭" },
  { letter: "E", letterIndex: 2, accidentalGlyph: null },
  { letter: "F", letterIndex: 3, accidentalGlyph: null },
  { letter: "G", letterIndex: 4, accidentalGlyph: "♭" },
  { letter: "G", letterIndex: 4, accidentalGlyph: null },
  { letter: "A", letterIndex: 5, accidentalGlyph: "♭" },
  { letter: "A", letterIndex: 5, accidentalGlyph: null },
  { letter: "B", letterIndex: 6, accidentalGlyph: "♭" },
  { letter: "B", letterIndex: 6, accidentalGlyph: null },
];

export type FretboardPosition = {
  stringId: GuitarStringId;
  fret: number;
};

export type NoteHuntNote = {
  id: string;
  midi: number;
  pitchClass: PitchClass;
  noteName: string;
  octave: number;
  staffStep: number;
  accidentalGlyph: "♯" | "♭" | null;
  duration: NoteDuration;
  sourceStringId: GuitarStringId;
  sourceFret: number;
  acceptedPositions: readonly FretboardPosition[];
};

function getSpelling(
  pitchClass: PitchClass,
  accidentalSelection: AccidentalSelection,
) {
  return accidentalSelection === "flats"
    ? FLAT_SPELLINGS[pitchClass]
    : SHARP_SPELLINGS[pitchClass];
}

export function getPitchClassLabel(
  pitchClass: PitchClass,
  accidentalSelection: AccidentalSelection,
) {
  const spelling = getSpelling(pitchClass, accidentalSelection);
  return `${spelling.letter}${spelling.accidentalGlyph ?? ""}`;
}

function getAllowedPitchClasses(settings: PracticeSettings) {
  const requested =
    settings.noteSelection === "natural"
      ? NATURAL_PITCH_CLASSES
      : settings.noteSelection === "custom"
        ? settings.selectedPitchClasses
        : ALL_PITCH_CLASSES;

  if (settings.accidentals === "none") {
    return requested.filter((pitchClass) =>
      NATURAL_PITCH_CLASSES.includes(pitchClass),
    );
  }

  return requested;
}

function getDuration(
  settings: PracticeSettings,
  random: () => number,
): NoteDuration {
  if (settings.duration !== "mixed") {
    return settings.duration;
  }

  const index = Math.min(
    MIXED_DURATIONS.length - 1,
    Math.floor(random() * MIXED_DURATIONS.length),
  );
  return MIXED_DURATIONS[index];
}

function createTarget(
  midi: number,
  sourcePosition: FretboardPosition,
  acceptedPositions: readonly FretboardPosition[],
  settings: PracticeSettings,
  duration: NoteDuration,
): Omit<NoteHuntNote, "id"> {
  const pitchClass = (midi % 12) as PitchClass;
  const octave = Math.floor(midi / 12) - 1;
  const spelling = getSpelling(pitchClass, settings.accidentals);
  const staffStep = octave * 7 + spelling.letterIndex - (4 * 7 + 2);

  return {
    midi,
    pitchClass,
    noteName: `${spelling.letter}${spelling.accidentalGlyph ?? ""}${octave}`,
    octave,
    staffStep,
    accidentalGlyph: spelling.accidentalGlyph,
    duration,
    sourceStringId: sourcePosition.stringId,
    sourceFret: sourcePosition.fret,
    acceptedPositions,
  };
}

export function getEligibleNoteHuntTargets(
  settings: PracticeSettings,
  positionRange: FretRange,
): readonly Omit<NoteHuntNote, "id">[] {
  const allowedPitchClasses = getAllowedPitchClasses(settings);
  const eligiblePositions = GUITAR_STRINGS.flatMap((guitarString) => {
    if (!settings.selectedStrings.includes(guitarString.id)) {
      return [];
    }

    return Array.from(
      { length: positionRange.end - positionRange.start + 1 },
      (_, offset) => {
        const fret = positionRange.start + offset;
        const midi = guitarString.openMidi + fret;
        return {
          midi,
          pitchClass: (midi % 12) as PitchClass,
          octave: Math.floor(midi / 12) - 1,
          position: { stringId: guitarString.id, fret },
        };
      },
    ).filter(
      ({ pitchClass, octave }) =>
        allowedPitchClasses.includes(pitchClass) &&
        settings.selectedOctaves.includes(octave),
    );
  });

  if (settings.stringRule === "exact-string") {
    return eligiblePositions.map(({ midi, position }) =>
      createTarget(midi, position, [position], settings, "quarter"),
    );
  }

  const positionsByMidi = new Map<number, FretboardPosition[]>();
  for (const { midi, position } of eligiblePositions) {
    const positions = positionsByMidi.get(midi) ?? [];
    positions.push(position);
    positionsByMidi.set(midi, positions);
  }

  return Array.from(positionsByMidi, ([midi, positions]) =>
    createTarget(midi, positions[0], positions, settings, "quarter"),
  );
}

export function generateNoteHuntSequence(
  settings: PracticeSettings,
  positionRange: FretRange,
  random: () => number = Math.random,
): readonly NoteHuntNote[] {
  const pool = getEligibleNoteHuntTargets(settings, positionRange);
  if (pool.length === 0) {
    return [];
  }

  const notes: NoteHuntNote[] = [];
  for (let index = 0; index < settings.practiceLength; index += 1) {
    let poolIndex = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    const previous = notes[index - 1];

    if (pool.length > 1 && previous) {
      const candidate = pool[poolIndex];
      const repeatsPrevious =
        candidate.midi === previous.midi &&
        candidate.sourceStringId === previous.sourceStringId &&
        candidate.sourceFret === previous.sourceFret;
      if (repeatsPrevious) {
        poolIndex = (poolIndex + 1) % pool.length;
      }
    }

    const target = pool[poolIndex];
    notes.push({
      ...target,
      id: `note-hunt-${index}-${target.midi}-${target.sourceStringId}-${target.sourceFret}`,
      duration: getDuration(settings, random),
    });
  }

  return notes;
}

export function isNoteHuntInputCorrect(
  note: NoteHuntNote,
  position: FretboardPosition,
) {
  return note.acceptedPositions.some(
    (acceptedPosition) =>
      acceptedPosition.stringId === position.stringId &&
      acceptedPosition.fret === position.fret,
  );
}
