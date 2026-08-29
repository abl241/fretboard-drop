import { describe, expect, it } from "vitest";
import {
  SURVIVAL_MIN_RESPONSE_WINDOW_MS,
  SURVIVAL_MIN_SAMPLES_FOR_ADAPTATION,
  SURVIVAL_STARTING_RESPONSE_WINDOW_MS,
  applySurvivalCorrectAnswer,
  createInitialSurvivalDifficulty,
  type SurvivalDifficultyState,
} from "./survivalDifficulty";

function answerAtRatio(
  state: SurvivalDifficultyState,
  responseRatio: number,
): SurvivalDifficultyState {
  return applySurvivalCorrectAnswer(state, {
    responseTimeMs: state.responseWindowMs * responseRatio,
    availableResponseWindowMs: state.responseWindowMs,
  });
}

function answerRepeatedly(responseRatio: number, count: number): SurvivalDifficultyState {
  let state = createInitialSurvivalDifficulty();
  for (let index = 0; index < count; index += 1) {
    state = answerAtRatio(state, responseRatio);
  }
  return state;
}

describe("Survival adaptive difficulty", () => {
  it("starts with the centralized initial response window", () => {
    expect(SURVIVAL_STARTING_RESPONSE_WINDOW_MS).toBe(5_000);
    expect(SURVIVAL_MIN_SAMPLES_FOR_ADAPTATION).toBe(2);
    expect(createInitialSurvivalDifficulty()).toEqual({
      responseWindowMs: SURVIVAL_STARTING_RESPONSE_WINDOW_MS,
      recentResponseRatios: [],
      successfulAnswers: 0,
    });
  });

  it("accelerates much more for consistently fast answers than slow correct answers", () => {
    const fast = answerRepeatedly(0.2, 4);
    const slow = answerRepeatedly(0.82, 4);

    expect(fast.responseWindowMs).toBeLessThan(slow.responseWindowMs);
    expect(SURVIVAL_STARTING_RESPONSE_WINDOW_MS - fast.responseWindowMs)
      .toBeGreaterThan((SURVIVAL_STARTING_RESPONSE_WINDOW_MS - slow.responseWindowMs) * 5);
  });

  it("does not overreact to one isolated extremely fast answer", () => {
    let state = createInitialSurvivalDifficulty();
    state = answerAtRatio(state, 0.82);
    state = answerAtRatio(state, 0.01);
    state = answerAtRatio(state, 0.82);
    const consistentlyFast = answerRepeatedly(0.01, 3);

    expect(state.responseWindowMs).toBeGreaterThan(SURVIVAL_STARTING_RESPONSE_WINDOW_MS * 0.88);
    expect(state.responseWindowMs).toBeGreaterThan(consistentlyFast.responseWindowMs);
  });

  it("moves a consistently fast player toward challenging windows quickly", () => {
    const state = answerRepeatedly(0.18, 7);
    expect(state.responseWindowMs).toBeLessThan(2_300);
  });

  it("never goes below the minimum playable response window", () => {
    const state = answerRepeatedly(0.05, 100);
    expect(state.responseWindowMs).toBe(SURVIVAL_MIN_RESPONSE_WINDOW_MS);
  });
});
