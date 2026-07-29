import {
  classifyRhythmTiming,
  getRhythmBeatMs,
  NOTE_HUNT_NOTE_GAP_MS,
  NOTE_HUNT_NORMALIZED_VELOCITY_PER_SECOND,
  NOTE_HUNT_START_NORMALIZED_X,
  NOTE_HUNT_WAVE_GAP_MS,
  NOTE_HUNT_WAVE_SIZE,
  RHYTHM_COMBO_BONUS,
  RHYTHM_DURATION_BEATS,
  RHYTHM_FIRST_ONSET_BEATS,
  RHYTHM_SCORE_BY_JUDGEMENT,
  RHYTHM_TIMING_WINDOWS_MS,
  RHYTHM_VISUAL_TRAVEL_BEATS,
} from "./config/staffReadingConfig";
import {
  isNoteHuntInputCorrect,
  type FretboardPosition,
  type NoteHuntNote,
} from "./noteHuntModel";
import type {
  RhythmInputJudgement,
  StaffReadingMode,
} from "./types";

export type StaffReadingPhase = "settings" | "countdown" | "playing" | "results";
export type NoteHuntPhase = StaffReadingPhase;

export type StaffReadingFeedback = {
  tone:
    | "success"
    | "miss"
    | "try-again"
    | "perfect"
    | "good"
    | "early"
    | "late"
    | "too-early";
  message: string;
  judgement?: RhythmInputJudgement;
};
export type NoteHuntFeedback = StaffReadingFeedback;

export type ActiveNoteTiming =
  | { kind: "note-hunt" }
  | {
      kind: "rhythm";
      scheduledOnset: number;
      missAt: number;
    };

export type RhythmTimelineEntry = Readonly<{
  noteId: string;
  beatPosition: number;
  visualStartsAt: number;
  scheduledOnset: number;
}>;

export type StaffReadingLifecycle =
  | { status: "idle" }
  | {
      status: "active";
      noteId: string;
      startedAt: number;
      timing: ActiveNoteTiming;
    }
  | {
      status: "pause";
      nextNoteId: string;
      until: number;
      kind: "between-notes" | "between-waves";
    };
export type NoteHuntLifecycle = StaffReadingLifecycle;

export type RhythmTimingCounts = {
  perfect: number;
  good: number;
  early: number;
  late: number;
};

export type StaffReadingGameState = {
  phase: StaffReadingPhase;
  mode: StaffReadingMode;
  bpm: number;
  runId: number;
  countdownValue: number;
  notes: readonly NoteHuntNote[];
  activeIndex: number;
  lifecycle: StaffReadingLifecycle;
  runStartedAt: number | null;
  finishedAt: number | null;
  score: number;
  hits: number;
  misses: number;
  wrongAttempts: number;
  combo: number;
  bestCombo: number;
  rhythmTimeline: readonly RhythmTimelineEntry[];
  rhythmTiming: RhythmTimingCounts;
  feedback: StaffReadingFeedback | null;
};
export type NoteHuntGameState = StaffReadingGameState;

export type StaffReadingGameAction =
  | {
      type: "START";
      notes: readonly NoteHuntNote[];
      mode?: StaffReadingMode;
      bpm?: number;
    }
  | { type: "COUNTDOWN_STEP"; runId: number; now: number }
  | {
      type: "PLAY_POSITION";
      runId: number;
      noteId: string;
      position: FretboardPosition;
      now: number;
    }
  | { type: "MISS_ACTIVE_NOTE"; runId: number; noteId: string; now: number }
  | { type: "ACTIVATE_NEXT"; runId: number; noteId: string; now: number }
  | { type: "RETURN_TO_SETTINGS" };
export type NoteHuntGameAction = StaffReadingGameAction;

export function createInitialStaffReadingGameState(): StaffReadingGameState {
  return {
    phase: "settings",
    mode: "note-hunt",
    bpm: 100,
    runId: 0,
    countdownValue: 3,
    notes: [],
    activeIndex: 0,
    lifecycle: { status: "idle" },
    runStartedAt: null,
    finishedAt: null,
    score: 0,
    hits: 0,
    misses: 0,
    wrongAttempts: 0,
    combo: 0,
    bestCombo: 0,
    rhythmTimeline: [],
    rhythmTiming: {
      perfect: 0,
      good: 0,
      early: 0,
      late: 0,
    },
    feedback: null,
  };
}

export const createInitialNoteHuntGameState =
  createInitialStaffReadingGameState;

function createActiveLifecycle(
  state: StaffReadingGameState,
  note: NoteHuntNote,
  noteIndex: number,
  now: number,
): Extract<StaffReadingLifecycle, { status: "active" }> | null {
  if (state.mode === "note-hunt") {
    return {
      status: "active",
      noteId: note.id,
      startedAt: now,
      timing: { kind: "note-hunt" },
    };
  }

  const timelineEntry = state.rhythmTimeline[noteIndex];
  if (!timelineEntry || timelineEntry.noteId !== note.id) {
    return null;
  }

  return {
    status: "active",
    noteId: note.id,
    startedAt: timelineEntry.visualStartsAt,
    timing: {
      kind: "rhythm",
      scheduledOnset: timelineEntry.scheduledOnset,
      missAt:
        timelineEntry.scheduledOnset + RHYTHM_TIMING_WINDOWS_MS.late,
    },
  };
}

export function createRhythmTimeline(
  notes: readonly NoteHuntNote[],
  bpm: number,
  runStartedAt: number,
): readonly RhythmTimelineEntry[] {
  const beatMs = getRhythmBeatMs(bpm);
  let beatPosition = RHYTHM_FIRST_ONSET_BEATS;
  const timeline = notes.map((note) => {
    const scheduledOnset = runStartedAt + beatPosition * beatMs;
    const entry = Object.freeze({
      noteId: note.id,
      beatPosition,
      visualStartsAt:
        scheduledOnset - RHYTHM_VISUAL_TRAVEL_BEATS * beatMs,
      scheduledOnset,
    });
    beatPosition += RHYTHM_DURATION_BEATS[note.duration];
    return entry;
  });

  return Object.freeze(timeline);
}

function advanceAfterResolution(
  state: StaffReadingGameState,
  now: number,
  patch: Partial<StaffReadingGameState>,
): StaffReadingGameState {
  const nextIndex = state.activeIndex + 1;
  if (nextIndex >= state.notes.length) {
    return {
      ...state,
      ...patch,
      phase: "results",
      finishedAt: now,
      lifecycle: { status: "idle" },
    };
  }

  const startsNewWave = nextIndex % NOTE_HUNT_WAVE_SIZE === 0;
  const nextNote = state.notes[nextIndex];
  const noteHuntGap = startsNewWave
    ? NOTE_HUNT_WAVE_GAP_MS
    : NOTE_HUNT_NOTE_GAP_MS;
  const nextRhythmEntry = state.rhythmTimeline[nextIndex];

  if (state.mode === "rhythm-challenge" && !nextRhythmEntry) {
    return state;
  }

  return {
    ...state,
    ...patch,
    activeIndex: nextIndex,
    lifecycle: {
      status: "pause",
      nextNoteId: nextNote.id,
      until:
        state.mode === "rhythm-challenge"
          ? nextRhythmEntry.visualStartsAt
          : now + noteHuntGap,
      kind: startsNewWave ? "between-waves" : "between-notes",
    },
  };
}

function actionMatchesActiveNote(
  state: StaffReadingGameState,
  runId: number,
  noteId: string,
) {
  return (
    state.phase === "playing" &&
    state.runId === runId &&
    state.lifecycle.status === "active" &&
    state.lifecycle.noteId === noteId &&
    state.notes[state.activeIndex]?.id === noteId
  );
}

function resolveRhythmHit(
  state: StaffReadingGameState,
  activeNote: NoteHuntNote,
  now: number,
): StaffReadingGameState {
  if (
    state.lifecycle.status !== "active" ||
    state.lifecycle.timing.kind !== "rhythm"
  ) {
    return state;
  }

  const judgement = classifyRhythmTiming(
    now - state.lifecycle.timing.scheduledOnset,
  );

  if (judgement === "too-early") {
    return {
      ...state,
      feedback: {
        tone: "too-early",
        judgement,
        message: "Too Early",
      },
    };
  }

  if (judgement === "miss") {
    return advanceAfterResolution(state, now, {
      misses: state.misses + 1,
      combo: 0,
      feedback: {
        tone: "miss",
        judgement,
        message: `${activeNote.noteName} passed the Hit Zone.`,
      },
    });
  }

  const maintainsCombo = judgement === "perfect" || judgement === "good";
  const nextCombo = maintainsCombo ? state.combo + 1 : 0;
  const comboBonus = maintainsCombo
    ? RHYTHM_COMBO_BONUS[judgement] * state.combo
    : 0;

  return advanceAfterResolution(state, now, {
    score:
      state.score + RHYTHM_SCORE_BY_JUDGEMENT[judgement] + comboBonus,
    hits: state.hits + 1,
    combo: nextCombo,
    bestCombo: Math.max(state.bestCombo, nextCombo),
    rhythmTiming: {
      ...state.rhythmTiming,
      [judgement]: state.rhythmTiming[judgement] + 1,
    },
    feedback: {
      tone: judgement,
      judgement,
      message:
        judgement === "perfect"
          ? "Perfect"
          : judgement === "good"
            ? "Good"
            : judgement === "early"
              ? "Early"
              : "Late",
    },
  });
}

export function staffReadingGameReducer(
  state: StaffReadingGameState,
  action: StaffReadingGameAction,
): StaffReadingGameState {
  switch (action.type) {
    case "START": {
      if (action.notes.length === 0) {
        return state;
      }

      const initial = createInitialStaffReadingGameState();
      return {
        ...initial,
        phase: "countdown",
        mode: action.mode ?? "note-hunt",
        bpm: action.bpm ?? initial.bpm,
        runId: state.runId + 1,
        notes: action.notes,
      };
    }

    case "COUNTDOWN_STEP": {
      if (state.phase !== "countdown" || state.runId !== action.runId) {
        return state;
      }
      if (state.countdownValue > 1) {
        return { ...state, countdownValue: state.countdownValue - 1 };
      }
      if (
        state.mode === "rhythm-challenge" &&
        state.countdownValue === 1
      ) {
        return { ...state, countdownValue: 0 };
      }

      const rhythmTimeline =
        state.mode === "rhythm-challenge"
          ? createRhythmTimeline(state.notes, state.bpm, action.now)
          : [];
      const runningState = {
        ...state,
        rhythmTimeline,
        runStartedAt: action.now,
      };
      const lifecycle = createActiveLifecycle(
        runningState,
        state.notes[0],
        0,
        action.now,
      );

      if (!lifecycle) {
        return state;
      }

      return {
        ...runningState,
        phase: "playing",
        countdownValue: 0,
        lifecycle,
      };
    }

    case "PLAY_POSITION": {
      if (!actionMatchesActiveNote(state, action.runId, action.noteId)) {
        return state;
      }
      const activeNote = state.notes[state.activeIndex];
      if (!activeNote) {
        return state;
      }
      if (!isNoteHuntInputCorrect(activeNote, action.position)) {
        return {
          ...state,
          wrongAttempts: state.wrongAttempts + 1,
          combo: 0,
          feedback: {
            tone: "try-again",
            judgement:
              state.mode === "rhythm-challenge" ? "wrong-note" : undefined,
            message:
              state.mode === "rhythm-challenge"
                ? "Wrong note"
                : "That position does not match the active note. Keep reading.",
          },
        };
      }

      if (state.mode === "rhythm-challenge") {
        return resolveRhythmHit(state, activeNote, action.now);
      }

      const nextCombo = state.combo + 1;
      return advanceAfterResolution(state, action.now, {
        score: state.score + 100 + state.combo * 15,
        hits: state.hits + 1,
        combo: nextCombo,
        bestCombo: Math.max(state.bestCombo, nextCombo),
        feedback: {
          tone: "success",
          message: `${activeNote.noteName} captured.`,
        },
      });
    }

    case "MISS_ACTIVE_NOTE": {
      if (!actionMatchesActiveNote(state, action.runId, action.noteId)) {
        return state;
      }
      const activeNote = state.notes[state.activeIndex];
      if (!activeNote) {
        return state;
      }
      return advanceAfterResolution(state, action.now, {
        misses: state.misses + 1,
        combo: 0,
        feedback: {
          tone: "miss",
          judgement:
            state.mode === "rhythm-challenge" ? "miss" : undefined,
          message:
            state.mode === "rhythm-challenge"
              ? `${activeNote.noteName} passed the Hit Zone.`
              : `${activeNote.noteName} reached the Capture Line.`,
        },
      });
    }

    case "ACTIVATE_NEXT": {
      if (
        state.phase !== "playing" ||
        state.runId !== action.runId ||
        state.lifecycle.status !== "pause" ||
        state.lifecycle.nextNoteId !== action.noteId ||
        state.notes[state.activeIndex]?.id !== action.noteId
      ) {
        return state;
      }
      const lifecycle = createActiveLifecycle(
        state,
        state.notes[state.activeIndex],
        state.activeIndex,
        action.now,
      );

      if (!lifecycle) {
        return state;
      }

      return {
        ...state,
        lifecycle,
        feedback: null,
      };
    }

    case "RETURN_TO_SETTINGS":
      return {
        ...createInitialStaffReadingGameState(),
        runId: state.runId,
      };
  }
}

export const noteHuntGameReducer = staffReadingGameReducer;

export function getActiveNote(state: StaffReadingGameState) {
  if (state.phase !== "playing" || state.lifecycle.status !== "active") {
    return null;
  }

  const activeNote = state.notes[state.activeIndex];
  return activeNote?.id === state.lifecycle.noteId ? activeNote : null;
}

export function hasValidNoteHuntProgressState(
  state: StaffReadingGameState,
) {
  if (state.phase !== "playing") {
    return true;
  }

  if (state.lifecycle.status === "active") {
    return getActiveNote(state) !== null;
  }

  if (state.lifecycle.status === "pause") {
    return (
      Number.isFinite(state.lifecycle.until) &&
      state.notes[state.activeIndex]?.id === state.lifecycle.nextNoteId
    );
  }

  return false;
}

export function getStaffReadingAccuracy(state: StaffReadingGameState) {
  const attempts = state.hits + state.misses + state.wrongAttempts;

  if (attempts === 0) {
    return 0;
  }

  if (state.mode === "note-hunt") {
    return (state.hits / attempts) * 100;
  }

  const onTimeHits = state.rhythmTiming.perfect + state.rhythmTiming.good;
  return (onTimeHits / attempts) * 100;
}

export const getNoteHuntAccuracy = getStaffReadingAccuracy;

export function getNoteHuntElapsedMs(
  state: StaffReadingGameState,
  now: number,
) {
  if (state.runStartedAt === null) {
    return 0;
  }
  return Math.max(0, (state.finishedAt ?? now) - state.runStartedAt);
}

export function getNoteHuntWave(state: StaffReadingGameState) {
  const totalWaves = Math.max(
    1,
    Math.ceil(state.notes.length / NOTE_HUNT_WAVE_SIZE),
  );
  const currentWave = Math.min(
    totalWaves,
    Math.floor(state.activeIndex / NOTE_HUNT_WAVE_SIZE) + 1,
  );
  return { currentWave, totalWaves };
}

export function getNoteTravelDurationMs(boundaryNormalizedX: number) {
  const distance = Math.max(
    0,
    NOTE_HUNT_START_NORMALIZED_X - boundaryNormalizedX,
  );
  return (distance / NOTE_HUNT_NORMALIZED_VELOCITY_PER_SECOND) * 1000;
}
