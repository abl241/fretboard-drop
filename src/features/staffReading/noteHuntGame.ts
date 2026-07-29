import {
  NOTE_HUNT_NOTE_GAP_MS,
  NOTE_HUNT_NORMALIZED_VELOCITY_PER_SECOND,
  NOTE_HUNT_START_NORMALIZED_X,
  NOTE_HUNT_WAVE_GAP_MS,
  NOTE_HUNT_WAVE_SIZE,
} from "./config/staffReadingConfig";
import {
  isNoteHuntInputCorrect,
  type FretboardPosition,
  type NoteHuntNote,
} from "./noteHuntModel";

export type NoteHuntPhase = "settings" | "countdown" | "playing" | "results";

export type NoteHuntFeedback = {
  tone: "success" | "miss" | "try-again";
  message: string;
};

export type NoteHuntLifecycle =
  | { status: "idle" }
  | { status: "active"; noteId: string; startedAt: number }
  | {
      status: "pause";
      nextNoteId: string;
      until: number;
      kind: "between-notes" | "between-waves";
    };

export type NoteHuntGameState = {
  phase: NoteHuntPhase;
  runId: number;
  countdownValue: number;
  notes: readonly NoteHuntNote[];
  activeIndex: number;
  lifecycle: NoteHuntLifecycle;
  runStartedAt: number | null;
  finishedAt: number | null;
  score: number;
  hits: number;
  misses: number;
  wrongAttempts: number;
  combo: number;
  bestCombo: number;
  feedback: NoteHuntFeedback | null;
};

export type NoteHuntGameAction =
  | { type: "START"; notes: readonly NoteHuntNote[] }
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

export function createInitialNoteHuntGameState(): NoteHuntGameState {
  return {
    phase: "settings",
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
    feedback: null,
  };
}

function advanceAfterResolution(
  state: NoteHuntGameState,
  now: number,
  patch: Partial<NoteHuntGameState>,
): NoteHuntGameState {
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
  return {
    ...state,
    ...patch,
    activeIndex: nextIndex,
    lifecycle: {
      status: "pause",
      nextNoteId: nextNote.id,
      until:
        now + (startsNewWave ? NOTE_HUNT_WAVE_GAP_MS : NOTE_HUNT_NOTE_GAP_MS),
      kind: startsNewWave ? "between-waves" : "between-notes",
    },
  };
}

function actionMatchesActiveNote(
  state: NoteHuntGameState,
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

export function noteHuntGameReducer(
  state: NoteHuntGameState,
  action: NoteHuntGameAction,
): NoteHuntGameState {
  switch (action.type) {
    case "START":
      if (action.notes.length === 0) {
        return state;
      }
      return {
        ...createInitialNoteHuntGameState(),
        phase: "countdown",
        runId: state.runId + 1,
        notes: action.notes,
      };

    case "COUNTDOWN_STEP":
      if (state.phase !== "countdown" || state.runId !== action.runId) {
        return state;
      }
      if (state.countdownValue > 1) {
        return { ...state, countdownValue: state.countdownValue - 1 };
      }
      return {
        ...state,
        phase: "playing",
        countdownValue: 0,
        lifecycle: {
          status: "active",
          noteId: state.notes[0].id,
          startedAt: action.now,
        },
        runStartedAt: action.now,
      };

    case "PLAY_POSITION": {
      if (
        !actionMatchesActiveNote(
          state,
          action.runId,
          action.noteId,
        )
      ) {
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
            message: "That position does not match the active note. Keep reading.",
          },
        };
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
      if (
        !actionMatchesActiveNote(
          state,
          action.runId,
          action.noteId,
        )
      ) {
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
          message: `${activeNote.noteName} reached the Capture Line.`,
        },
      });
    }

    case "ACTIVATE_NEXT":
      if (
        state.phase !== "playing" ||
        state.runId !== action.runId ||
        state.lifecycle.status !== "pause" ||
        state.lifecycle.nextNoteId !== action.noteId ||
        state.notes[state.activeIndex]?.id !== action.noteId
      ) {
        return state;
      }
      return {
        ...state,
        lifecycle: {
          status: "active",
          noteId: action.noteId,
          startedAt: action.now,
        },
        feedback: null,
      };

    case "RETURN_TO_SETTINGS":
      return {
        ...createInitialNoteHuntGameState(),
        runId: state.runId,
      };
  }
}

export function getActiveNote(state: NoteHuntGameState) {
  if (state.phase !== "playing" || state.lifecycle.status !== "active") {
    return null;
  }

  const activeNote = state.notes[state.activeIndex];
  return activeNote?.id === state.lifecycle.noteId ? activeNote : null;
}

export function hasValidNoteHuntProgressState(state: NoteHuntGameState) {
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

export function getNoteHuntAccuracy(state: NoteHuntGameState) {
  const attempts = state.hits + state.misses + state.wrongAttempts;
  return attempts === 0 ? 0 : (state.hits / attempts) * 100;
}

export function getNoteHuntElapsedMs(
  state: NoteHuntGameState,
  now: number,
) {
  if (state.runStartedAt === null) {
    return 0;
  }
  return Math.max(0, (state.finishedAt ?? now) - state.runStartedAt);
}

export function getNoteHuntWave(state: NoteHuntGameState) {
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
