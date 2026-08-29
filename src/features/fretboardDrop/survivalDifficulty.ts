export const SURVIVAL_STARTING_RESPONSE_WINDOW_MS = 5_000;
export const SURVIVAL_MIN_RESPONSE_WINDOW_MS = 1_400;
export const SURVIVAL_RECENT_SAMPLE_SIZE = 5;
export const SURVIVAL_MIN_SAMPLES_FOR_ADAPTATION = 2;

export const SURVIVAL_STRONG_ACCELERATION_RATIO = 0.18;
export const SURVIVAL_MODERATE_ACCELERATION_RATIO = 0.08;
export const SURVIVAL_MINIMAL_ACCELERATION_RATIO = 0.02;

export const SURVIVAL_STRONG_RESPONSE_RATIO_THRESHOLD = 0.32;
export const SURVIVAL_MODERATE_RESPONSE_RATIO_THRESHOLD = 0.58;
export const SURVIVAL_SUSTAINED_SUCCESS_BONUS_PER_CORRECT = 0.02;
export const SURVIVAL_MAX_SUSTAINED_SUCCESS_BONUS = 0.35;

export type SurvivalDifficultyState = {
  responseWindowMs: number;
  recentResponseRatios: readonly number[];
  successfulAnswers: number;
};

export type SurvivalCorrectAnswer = {
  responseTimeMs: number;
  availableResponseWindowMs: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }
  return sorted[middle];
}

export function createInitialSurvivalDifficulty(): SurvivalDifficultyState {
  return {
    responseWindowMs: SURVIVAL_STARTING_RESPONSE_WINDOW_MS,
    recentResponseRatios: [],
    successfulAnswers: 0,
  };
}

export function applySurvivalCorrectAnswer(
  state: SurvivalDifficultyState,
  answer: SurvivalCorrectAnswer,
): SurvivalDifficultyState {
  const responseRatio = clamp(
    answer.responseTimeMs / Math.max(1, answer.availableResponseWindowMs),
    0,
    1,
  );
  const recentResponseRatios = [...state.recentResponseRatios, responseRatio]
    .slice(-SURVIVAL_RECENT_SAMPLE_SIZE);
  const successfulAnswers = state.successfulAnswers + 1;

  if (recentResponseRatios.length < SURVIVAL_MIN_SAMPLES_FOR_ADAPTATION) {
    return {
      responseWindowMs: state.responseWindowMs,
      recentResponseRatios,
      successfulAnswers,
    };
  }

  const sustainedResponseRatio = median(recentResponseRatios);
  const baseAcceleration = sustainedResponseRatio <= SURVIVAL_STRONG_RESPONSE_RATIO_THRESHOLD
    ? SURVIVAL_STRONG_ACCELERATION_RATIO
    : sustainedResponseRatio <= SURVIVAL_MODERATE_RESPONSE_RATIO_THRESHOLD
      ? SURVIVAL_MODERATE_ACCELERATION_RATIO
      : SURVIVAL_MINIMAL_ACCELERATION_RATIO;
  const sustainedSuccessMultiplier = 1 + Math.min(
    SURVIVAL_MAX_SUSTAINED_SUCCESS_BONUS,
    successfulAnswers * SURVIVAL_SUSTAINED_SUCCESS_BONUS_PER_CORRECT,
  );
  const nextResponseWindowMs = Math.max(
    SURVIVAL_MIN_RESPONSE_WINDOW_MS,
    Math.round(state.responseWindowMs * (1 - baseAcceleration * sustainedSuccessMultiplier)),
  );

  return {
    responseWindowMs: nextResponseWindowMs,
    recentResponseRatios,
    successfulAnswers,
  };
}
