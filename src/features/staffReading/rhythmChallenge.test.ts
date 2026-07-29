import { describe, expect, it } from "vitest";
import {
  classifyRhythmTiming,
} from "./config/staffReadingConfig";
import {
  createInitialStaffReadingGameState,
  createRhythmTimeline,
  getActiveNote,
  getStaffReadingAccuracy,
  staffReadingGameReducer,
  type StaffReadingGameState,
} from "./noteHuntGame";
import type { NoteHuntNote } from "./noteHuntModel";
import { getVisibleRhythmNotes } from "./rhythmVisualProjection";
import type { NoteDuration } from "./types";

function createNote(
  index: number,
  duration: NoteDuration = "quarter",
): NoteHuntNote {
  const stringId = index % 2 === 0 ? "low-e" : "a";
  const fret = index % 5;
  return {
    id: `rhythm-note-${index}`,
    midi: 40 + fret,
    pitchClass: ((40 + fret) % 12) as NoteHuntNote["pitchClass"],
    noteName: `Note ${index + 1}`,
    octave: 2,
    staffStep: -16 + index,
    accidentalGlyph: null,
    duration,
    sourceStringId: stringId,
    sourceFret: fret,
    acceptedPositions: [{ stringId, fret }],
  };
}

function beginRhythm(
  notes: readonly NoteHuntNote[],
  previous = createInitialStaffReadingGameState(),
  startAt = 0,
) {
  let state = staffReadingGameReducer(previous, {
    type: "START",
    notes,
    mode: "rhythm-challenge",
    bpm: 120,
  });

  for (let step = 1; step <= 4; step += 1) {
    state = staffReadingGameReducer(state, {
      type: "COUNTDOWN_STEP",
      runId: state.runId,
      now: startAt + step * 1000,
    });
  }

  return state;
}

function getScheduledOnset(state: StaffReadingGameState) {
  expect(state.lifecycle.status).toBe("active");
  if (
    state.lifecycle.status !== "active" ||
    state.lifecycle.timing.kind !== "rhythm"
  ) {
    throw new Error("Expected an active rhythm note");
  }
  return state.lifecycle.timing.scheduledOnset;
}

function playAt(
  state: StaffReadingGameState,
  deltaMs: number,
  useWrongPosition = false,
) {
  const active = getActiveNote(state);
  if (!active) {
    throw new Error("Expected an active note");
  }

  return staffReadingGameReducer(state, {
    type: "PLAY_POSITION",
    runId: state.runId,
    noteId: active.id,
    position: useWrongPosition
      ? { stringId: "high-e", fret: 12 }
      : active.acceptedPositions[0],
    now: getScheduledOnset(state) + deltaMs,
  });
}

function activateNext(
  state: StaffReadingGameState,
  now?: number,
) {
  expect(state.lifecycle.status).toBe("pause");
  if (state.lifecycle.status !== "pause") {
    return state;
  }

  return staffReadingGameReducer(state, {
    type: "ACTIVATE_NEXT",
    runId: state.runId,
    noteId: state.lifecycle.nextNoteId,
    now: now ?? state.lifecycle.until,
  });
}

describe("Rhythm Challenge shared ruleset", () => {
  it("uses a 3, 2, 1, Play countdown before activating the first note", () => {
    let state = staffReadingGameReducer(
      createInitialStaffReadingGameState(),
      {
        type: "START",
        notes: [createNote(0)],
        mode: "rhythm-challenge",
        bpm: 120,
      },
    );

    for (const expected of [2, 1, 0]) {
      state = staffReadingGameReducer(state, {
        type: "COUNTDOWN_STEP",
        runId: state.runId,
        now: 1000,
      });
      expect(state.phase).toBe("countdown");
      expect(state.countdownValue).toBe(expected);
    }

    state = staffReadingGameReducer(state, {
      type: "COUNTDOWN_STEP",
      runId: state.runId,
      now: 4000,
    });
    expect(state.phase).toBe("playing");
    expect(getActiveNote(state)?.id).toBe("rhythm-note-0");
  });

  it.each([
    [0, "perfect", 150, 1],
    [90, "good", 100, 1],
    [-150, "early", 40, 0],
    [150, "late", 40, 0],
  ] as const)(
    "classifies a %ims correct pitch as %s",
    (deltaMs, judgement, expectedScore, expectedCombo) => {
      const completed = playAt(beginRhythm([createNote(0)]), deltaMs);

      expect(completed.phase).toBe("results");
      expect(completed.rhythmTiming[judgement]).toBe(1);
      expect(completed.score).toBe(expectedScore);
      expect(completed.combo).toBe(expectedCombo);
      expect(completed.feedback?.judgement).toBe(judgement);
    },
  );

  it("reports a wrong note without resolving the active rhythm target", () => {
    const started = beginRhythm([createNote(0)]);
    const afterWrong = playAt(started, 0, true);

    expect(afterWrong.lifecycle).toEqual(started.lifecycle);
    expect(afterWrong.wrongAttempts).toBe(1);
    expect(afterWrong.feedback?.judgement).toBe("wrong-note");
    expect(afterWrong.combo).toBe(0);
  });

  it("marks an unanswered note missed and rejects its stale callback", () => {
    const started = beginRhythm([createNote(0)]);
    const active = getActiveNote(started);
    if (!active) {
      throw new Error("Expected an active note");
    }

    const missed = staffReadingGameReducer(started, {
      type: "MISS_ACTIVE_NOTE",
      runId: started.runId,
      noteId: active.id,
      now: getScheduledOnset(started) + 281,
    });
    const duplicate = staffReadingGameReducer(missed, {
      type: "MISS_ACTIVE_NOTE",
      runId: missed.runId,
      noteId: active.id,
      now: getScheduledOnset(started) + 282,
    });

    expect(missed).toMatchObject({
      phase: "results",
      misses: 1,
      score: 0,
      feedback: { judgement: "miss" },
    });
    expect(duplicate).toBe(missed);
  });

  it("completes a mixed run, crosses a wave, and keeps timing accuracy honest", () => {
    let state = beginRhythm(
      Array.from({ length: 8 }, (_, index) =>
        createNote(
          index,
          (["eighth", "quarter", "half", "whole"] as const)[index % 4],
        ),
      ),
    );
    const deltas = [0, 90, -150, 150, 0, 90, -150] as const;
    const pauseKinds: string[] = [];

    for (const delta of deltas) {
      state = playAt(state, delta);
      if (state.lifecycle.status === "pause") {
        pauseKinds.push(state.lifecycle.kind);
        state = activateNext(state);
      }
    }

    const active = getActiveNote(state);
    if (!active) {
      throw new Error("Expected the final active note");
    }
    state = staffReadingGameReducer(state, {
      type: "MISS_ACTIVE_NOTE",
      runId: state.runId,
      noteId: active.id,
      now: getScheduledOnset(state) + 281,
    });

    expect(state.phase).toBe("results");
    expect(state.rhythmTiming).toEqual({
      perfect: 2,
      good: 2,
      early: 2,
      late: 1,
    });
    expect(state.misses).toBe(1);
    expect(pauseKinds).toContain("between-waves");
    expect(getStaffReadingAccuracy(state)).toBe(50);
  });

  it("starts a clean consecutive run and ignores callbacks from the prior run", () => {
    const firstCompleted = playAt(beginRhythm([createNote(0)]), 0);
    const oldRunId = firstCompleted.runId;
    const second = beginRhythm([createNote(0)], firstCompleted, 10_000);
    const stale = staffReadingGameReducer(second, {
      type: "MISS_ACTIVE_NOTE",
      runId: oldRunId,
      noteId: "rhythm-note-0",
      now: 15_000,
    });

    expect(second.runId).toBe(oldRunId + 1);
    expect(second.score).toBe(0);
    expect(second.rhythmTiming.perfect).toBe(0);
    expect(stale).toBe(second);
  });

  it("keeps timing thresholds centralized and deterministic", () => {
    expect(classifyRhythmTiming(60)).toBe("perfect");
    expect(classifyRhythmTiming(-120)).toBe("good");
    expect(classifyRhythmTiming(-121)).toBe("early");
    expect(classifyRhythmTiming(-280)).toBe("early");
    expect(classifyRhythmTiming(-281)).toBe("too-early");
    expect(classifyRhythmTiming(121)).toBe("late");
    expect(classifyRhythmTiming(281)).toBe("miss");
  });

  it("builds one immutable timeline from run start, BPM, and cumulative beats", () => {
    const notes = [
      createNote(0, "quarter"),
      createNote(1, "half"),
      createNote(2, "eighth"),
    ];
    const timeline = createRhythmTimeline(notes, 120, 4000);

    expect(timeline.map((entry) => entry.beatPosition)).toEqual([4, 5, 7]);
    expect(timeline.map((entry) => entry.scheduledOnset)).toEqual([
      6000, 6500, 7500,
    ]);
    expect(timeline.map((entry) => entry.visualStartsAt)).toEqual([
      4000, 4500, 5500,
    ]);
    expect(
      timeline.map(
        (entry) => entry.scheduledOnset - entry.visualStartsAt,
      ),
    ).toEqual([2000, 2000, 2000]);
    expect(Object.isFrozen(timeline)).toBe(true);
    expect(timeline.every(Object.isFrozen)).toBe(true);
  });

  it("does not let a late hit delay the next scheduled onset", () => {
    const started = beginRhythm([createNote(0), createNote(1)]);
    const nextSchedule = started.rhythmTimeline[1];
    const afterLate = playAt(started, 150);

    expect(afterLate.lifecycle).toMatchObject({
      status: "pause",
      until: nextSchedule.visualStartsAt,
    });
    const nextActive = activateNext(
      afterLate,
      getScheduledOnset(started) + 150,
    );
    expect(getScheduledOnset(nextActive)).toBe(nextSchedule.scheduledOnset);
    expect(nextActive.rhythmTimeline).toBe(started.rhythmTimeline);
  });

  it("does not let a miss shift future scheduled onsets", () => {
    const started = beginRhythm([createNote(0), createNote(1)]);
    const active = getActiveNote(started);
    if (!active) {
      throw new Error("Expected an active note");
    }
    const nextSchedule = started.rhythmTimeline[1];
    const missed = staffReadingGameReducer(started, {
      type: "MISS_ACTIVE_NOTE",
      runId: started.runId,
      noteId: active.id,
      now: getScheduledOnset(started) + 281,
    });
    const nextActive = activateNext(
      missed,
      getScheduledOnset(started) + 281,
    );

    expect(getScheduledOnset(nextActive)).toBe(nextSchedule.scheduledOnset);
    expect(nextActive.rhythmTimeline).toBe(started.rhythmTimeline);
  });

  it("does not let an acceptable early hit advance later note onsets", () => {
    const started = beginRhythm([createNote(0), createNote(1)]);
    const nextSchedule = started.rhythmTimeline[1];
    const afterEarly = playAt(started, -150);
    const nextActive = activateNext(
      afterEarly,
      getScheduledOnset(started) - 150,
    );

    expect(getScheduledOnset(nextActive)).toBe(nextSchedule.scheduledOnset);
    expect(nextActive.rhythmTimeline).toBe(started.rhythmTimeline);
  });

  it("keeps a very early correct click unresolved without changing score or combo", () => {
    let state = beginRhythm([createNote(0), createNote(1)]);
    const firstOnset = getScheduledOnset(state);
    state = activateNext(playAt(state, 0), firstOnset);
    const activeBefore = getActiveNote(state);
    const scoreBefore = state.score;
    const comboBefore = state.combo;
    const afterTooEarly = playAt(state, -281);

    expect(getActiveNote(afterTooEarly)).toBe(activeBefore);
    expect(afterTooEarly.lifecycle).toBe(state.lifecycle);
    expect(afterTooEarly.score).toBe(scoreBefore);
    expect(afterTooEarly.combo).toBe(comboBefore);
    expect(afterTooEarly.hits).toBe(1);
    expect(afterTooEarly.feedback).toMatchObject({
      tone: "too-early",
      judgement: "too-early",
      message: "Too Early",
    });
  });

  it("keeps every scheduled onset identical across perfect, early, late, and missed play", () => {
    const notes = [createNote(0), createNote(1), createNote(2)];
    const perfect = playAt(beginRhythm(notes), 0);
    const early = playAt(beginRhythm(notes), -150);
    const late = playAt(beginRhythm(notes), 150);
    const missedStart = beginRhythm(notes);
    const missedNote = getActiveNote(missedStart);
    if (!missedNote) {
      throw new Error("Expected an active note");
    }
    const missed = staffReadingGameReducer(missedStart, {
      type: "MISS_ACTIVE_NOTE",
      runId: missedStart.runId,
      noteId: missedNote.id,
      now: getScheduledOnset(missedStart) + 281,
    });
    const schedules = [perfect, early, late, missed].map((state) =>
      state.rhythmTimeline.map((entry) => entry.scheduledOnset),
    );

    expect(schedules[1]).toEqual(schedules[0]);
    expect(schedules[2]).toEqual(schedules[0]);
    expect(schedules[3]).toEqual(schedules[0]);

    const comparisonTime =
      perfect.rhythmTimeline[1].scheduledOnset - 100;
    const positions = [perfect, early, late, missed].map((state) =>
      getVisibleRhythmNotes({
        notes: state.notes,
        timeline: state.rhythmTimeline,
        firstUnresolvedIndex: state.activeIndex,
        activeNoteId: null,
        currentTime: comparisonTime,
        hitZoneNormalizedX: 0.58,
      }).map((visualNote) => visualNote.normalizedX),
    );

    expect(positions[1]).toEqual(positions[0]);
    expect(positions[2]).toEqual(positions[0]);
    expect(positions[3]).toEqual(positions[0]);
  });

  it("does not let an upcoming visual note resolve scoring or dispatch a miss", () => {
    const started = beginRhythm([
      createNote(0),
      createNote(1),
      createNote(2),
    ]);
    const upcomingNote = started.notes[1];
    const attemptedHit = staffReadingGameReducer(started, {
      type: "PLAY_POSITION",
      runId: started.runId,
      noteId: upcomingNote.id,
      position: upcomingNote.acceptedPositions[0],
      now: started.rhythmTimeline[1].scheduledOnset,
    });
    const attemptedMiss = staffReadingGameReducer(started, {
      type: "MISS_ACTIVE_NOTE",
      runId: started.runId,
      noteId: upcomingNote.id,
      now: started.rhythmTimeline[1].scheduledOnset + 281,
    });

    expect(attemptedHit).toBe(started);
    expect(attemptedMiss).toBe(started);
  });
});
