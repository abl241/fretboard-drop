import { describe, expect, it } from "vitest";
import {
  createInitialNoteHuntGameState,
  getActiveNote,
  getNoteHuntAccuracy,
  getNoteHuntElapsedMs,
  getNoteTravelDurationMs,
  hasValidNoteHuntProgressState,
  noteHuntGameReducer,
  type NoteHuntGameState,
} from "./noteHuntGame";
import type { NoteHuntNote } from "./noteHuntModel";

function createNote(index: number): NoteHuntNote {
  const stringId = index % 2 === 0 ? "low-e" : "a";
  const fret = index % 5;
  return {
    id: `note-${index}`,
    midi: 40 + fret,
    pitchClass: ((40 + fret) % 12) as NoteHuntNote["pitchClass"],
    noteName: `Note ${index + 1}`,
    octave: 2,
    staffStep: -16 + index,
    accidentalGlyph: null,
    duration: "quarter",
    sourceStringId: stringId,
    sourceFret: fret,
    acceptedPositions: [{ stringId, fret }],
  };
}

function createNotes(count = 12) {
  return Array.from({ length: count }, (_, index) => createNote(index));
}

function begin(
  notes: readonly NoteHuntNote[],
  previousState = createInitialNoteHuntGameState(),
  startAt = 0,
) {
  let state = noteHuntGameReducer(previousState, {
    type: "START",
    notes,
  });
  for (let step = 1; step <= 3; step += 1) {
    state = noteHuntGameReducer(state, {
      type: "COUNTDOWN_STEP",
      runId: state.runId,
      now: startAt + step * 1000,
    });
  }
  return state;
}

function resolveActiveNote(
  state: NoteHuntGameState,
  outcome: "hit" | "miss",
  now: number,
) {
  const activeNote = getActiveNote(state);
  expect(activeNote).not.toBeNull();
  if (!activeNote) {
    return state;
  }

  if (outcome === "hit") {
    return noteHuntGameReducer(state, {
      type: "PLAY_POSITION",
      runId: state.runId,
      noteId: activeNote.id,
      position: activeNote.acceptedPositions[0],
      now,
    });
  }

  return noteHuntGameReducer(state, {
    type: "MISS_ACTIVE_NOTE",
    runId: state.runId,
    noteId: activeNote.id,
    now,
  });
}

function activatePendingNote(
  state: NoteHuntGameState,
  nowOffset = 0,
) {
  expect(state.lifecycle.status).toBe("pause");
  if (state.lifecycle.status !== "pause") {
    return state;
  }

  return noteHuntGameReducer(state, {
    type: "ACTIVATE_NEXT",
    runId: state.runId,
    noteId: state.lifecycle.nextNoteId,
    now: state.lifecycle.until + nowOffset,
  });
}

function completeRun(
  initialState: NoteHuntGameState,
  outcomes: readonly ("hit" | "miss")[],
) {
  let state = initialState;
  const pauseKinds: string[] = [];

  outcomes.forEach((outcome, index) => {
    expect(hasValidNoteHuntProgressState(state)).toBe(true);
    state = resolveActiveNote(state, outcome, 4000 + index * 1000);
    expect(hasValidNoteHuntProgressState(state)).toBe(true);

    if (state.phase === "playing" && state.lifecycle.status === "pause") {
      pauseKinds.push(state.lifecycle.kind);
      state = activatePendingNote(state, -0.01);
      expect(hasValidNoteHuntProgressState(state)).toBe(true);
    }
  });

  return { state, pauseKinds };
}

describe("Note Hunt game state", () => {
  it("counts down into a live run and scores a correct capture", () => {
    const state = begin([createNote(0)]);
    const completed = resolveActiveNote(state, "hit", 4500);

    expect(state.phase).toBe("playing");
    expect(completed).toMatchObject({
      phase: "results",
      score: 100,
      hits: 1,
      misses: 0,
      combo: 1,
      bestCombo: 1,
      finishedAt: 4500,
      lifecycle: { status: "idle" },
    });
    expect(getNoteHuntAccuracy(completed)).toBe(100);
    expect(getNoteHuntElapsedMs(completed, 9999)).toBe(1500);
  });

  it("completes all 12 hits and crosses both wave boundaries", () => {
    const { state, pauseKinds } = completeRun(
      begin(createNotes()),
      Array.from({ length: 12 }, () => "hit" as const),
    );

    expect(state.phase).toBe("results");
    expect(state.hits).toBe(12);
    expect(state.misses).toBe(0);
    expect(state.activeIndex).toBe(11);
    expect(
      pauseKinds.filter((kind) => kind === "between-waves"),
    ).toHaveLength(2);
  });

  it("completes a 12-note all-miss run", () => {
    const { state } = completeRun(
      begin(createNotes()),
      Array.from({ length: 12 }, () => "miss" as const),
    );

    expect(state).toMatchObject({
      phase: "results",
      hits: 0,
      misses: 12,
      score: 0,
      lifecycle: { status: "idle" },
    });
  });

  it("completes a mixed hit/miss run without losing queue alignment", () => {
    const outcomes = Array.from(
      { length: 12 },
      (_, index) => (index % 3 === 0 ? "miss" : "hit") as "hit" | "miss",
    );
    const { state } = completeRun(begin(createNotes()), outcomes);

    expect(state.phase).toBe("results");
    expect(state.hits).toBe(8);
    expect(state.misses).toBe(4);
    expect(state.hits + state.misses).toBe(12);
    expect(state.activeIndex).toBe(11);
  });

  it("activates a scheduled note even when the timer fires fractionally early", () => {
    const pending = resolveActiveNote(
      begin([createNote(0), createNote(1)]),
      "miss",
      5000,
    );
    const activated = activatePendingNote(pending, -0.01);

    expect(activated.lifecycle).toMatchObject({
      status: "active",
      noteId: "note-1",
    });
    expect(getActiveNote(activated)?.id).toBe("note-1");
  });

  it("ignores rapid duplicate hits and stale animation callbacks", () => {
    const started = begin([createNote(0), createNote(1)]);
    const firstNote = getActiveNote(started);
    expect(firstNote).not.toBeNull();
    if (!firstNote) {
      return;
    }

    const resolved = resolveActiveNote(started, "hit", 5000);
    const duplicateHit = noteHuntGameReducer(resolved, {
      type: "PLAY_POSITION",
      runId: resolved.runId,
      noteId: firstNote.id,
      position: firstNote.acceptedPositions[0],
      now: 5000.1,
    });
    expect(duplicateHit).toBe(resolved);

    const secondActive = activatePendingNote(resolved);
    const staleMiss = noteHuntGameReducer(secondActive, {
      type: "MISS_ACTIVE_NOTE",
      runId: secondActive.runId,
      noteId: firstNote.id,
      now: 6000,
    });
    expect(staleMiss).toBe(secondActive);
    expect(staleMiss.hits).toBe(1);
    expect(staleMiss.misses).toBe(0);

    const completed = resolveActiveNote(staleMiss, "miss", 7000);
    const duplicateMiss = noteHuntGameReducer(completed, {
      type: "MISS_ACTIVE_NOTE",
      runId: completed.runId,
      noteId: "note-1",
      now: 7000.1,
    });
    expect(duplicateMiss).toBe(completed);
    expect(duplicateMiss.hits + duplicateMiss.misses).toBe(2);
  });

  it("completes a clean second run and rejects callbacks from the first run", () => {
    const notes = createNotes();
    const firstRun = completeRun(
      begin(notes),
      Array.from({ length: 12 }, () => "hit" as const),
    ).state;
    const firstRunId = firstRun.runId;
    let secondRun = begin(notes, firstRun, 20000);

    const staleCallback = noteHuntGameReducer(secondRun, {
      type: "MISS_ACTIVE_NOTE",
      runId: firstRunId,
      noteId: "note-0",
      now: 24000,
    });
    expect(staleCallback).toBe(secondRun);
    expect(secondRun.runId).toBe(firstRunId + 1);

    secondRun = completeRun(
      secondRun,
      Array.from({ length: 12 }, () => "miss" as const),
    ).state;
    expect(secondRun.phase).toBe("results");
    expect(secondRun.hits).toBe(0);
    expect(secondRun.misses).toBe(12);
  });

  it("makes every playing state either active or deterministically paused", () => {
    let state = begin(createNotes());
    expect(hasValidNoteHuntProgressState(state)).toBe(true);

    state = resolveActiveNote(state, "hit", 5000);
    expect(state.lifecycle.status).toBe("pause");
    expect(hasValidNoteHuntProgressState(state)).toBe(true);

    expect(
      hasValidNoteHuntProgressState({
        ...state,
        lifecycle: { status: "idle" },
      }),
    ).toBe(false);
  });

  it("uses one normalized constant velocity for every Capture Line setting", () => {
    const earlyLineDuration = getNoteTravelDurationMs(0.3);
    const lateLineDuration = getNoteTravelDurationMs(0.8);

    expect(earlyLineDuration).toBeGreaterThan(lateLineDuration);
    expect((0.96 - 0.3) / earlyLineDuration).toBeCloseTo(
      (0.96 - 0.8) / lateLineDuration,
      8,
    );
  });
});
