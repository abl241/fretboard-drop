import { useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Info, RotateCcw, SlidersHorizontal, Timer, Trophy, Volume2, VolumeX, X, Zap } from "lucide-react";
import { SHOW_DEBUG_HUD } from "@/lib/debugFlags";
import { buildCellNeedWeights, getWeakSpots, type CellNeedWeights, type WeakSpot } from "./adaptiveTargeting";
import { DOT_FRETS, DOUBLE_DOT_FRETS, OPEN_STRING_NOTES, getNoteAtFret, type Note } from "@/lib/fretboard";
import type {
  DropFeedback,
  DropFocusPoolCell,
  DropGameResult,
  DropGameState,
  DropMissReveal,
  DropPracticeContext,
  DropRunFormat,
  DropSpeedMode,
  DropStageCue,
  DropStringIndex,
  DropStringSelection,
  DropTarget,
  DropVisibleTargetContext,
} from "./dropGameTypes";
import {
  ALL_DROP_STRING_INDEXES,
  CURRENT_DROP_NOTE_POOL,
  DEFAULT_DROP_PRACTICE_CONTEXT,
  DEFAULT_DROP_RUN_FORMAT,
  DEFAULT_DROP_STRING_SELECTION,
  DROP_MAX_FRET,
  DROP_MIN_FRET,
  DROP_PROMPT_COMPACT_SIZE_PX,
  DROP_PROMPT_SIZE_PX,
  DROP_RUN_DURATION_MS,
  DROP_SPEED_MODE_CONFIGS,
  DROP_STRING_FOCUS_OPTIONS,
  DROP_TARGET_GENERATION_VERSION,
  DROP_TARGET_STREAM_SPAWN_INTERVAL_MS,
  calculateAccuracy,
  createInitialDropState,
  getActiveFallingTarget,
  getPlayableFallingTarget,
  getFallingTargetVisibleContexts,
  spawnStreamTarget,
  getCorrectFeedback,
  formatPracticeNoteLabel,
  getSelectedPracticeNotes,
  getPracticeLabel,
  getPacingTierUpMessage,
  getStringAccent,
  getStringFocusLabel,
  getStringSelectionKey,
  getStringSelectionLabel,
  getStringVisualState,
  getTargetProgress,
  getPromptTimeRemaining,
  getDropSpeedModeConfig,
  isNewDropPersonalBest,
  getWrongFeedback,
  isMatchingFret,
  makeDropTarget,
  makeFocusDropTarget,
  normalizeStringSelection,
  normalizePracticeNotes,
  normalizePracticeContext,
  readBestDropScore,
  readDropSpeedMode,
  readDropRunFormat,
  runFormatMissRemovesLife,
  runFormatUsesTimer,
  writeBestDropScore,
  writeDropSpeedMode,
  writeDropRunFormat,
} from "./dropGameUtils";
import { recordCompletedDropRunCounters, trackDropEvent, type DropAnalyticsPayload } from "./dropAnalytics";
import { DROP_FRETBOARD_GRID_COLS, DROP_FRETBOARD_ROW_GRID } from "./dropFretboardClasses";
import {
  DROP_FLUENCY_SCORE_VERSION,
  calculateFluencyScore,
  getAverageHitProgress,
  getFluencyScoreLabel,
  readBestFluencyScore,
  writeBestFluencyScore,
} from "./dropFluencyScore";
import { getResultsMotivation, getResultsMotivationMessage } from "./dropResultsMotivation";
import { playFretboardNote, playWrongBuzz, readNoteSoundEnabled, unlockNoteAudio, writeNoteSoundEnabled } from "./dropNoteAudio";
import {
  appendCompletedRunToHistory,
  getLastFiveTrend,
  getRunHistoryForContext,
  type DropRunHistoryEntry,
  type DropRunTrend,
} from "./dropRunHistory";
import {
  flushCellProgressWrites,
  readCellProgressRecordsSync,
  recordCellProgressSafely,
  recordCorrectTargetCellProgress,
  recordMissedTargetCellProgress,
  recordWrongTargetCellProgress,
} from "./dropCellProgress";
import { FretboardDropStats } from "./FretboardDropStats";
import { HorizontalDeadlineStage } from "./HorizontalDeadlineStage";
import {
  applySurvivalCorrectAnswer,
  SURVIVAL_STARTING_RESPONSE_WINDOW_MS,
} from "./survivalDifficulty";

const PHONE_LANDSCAPE_MEDIA_QUERY = "(orientation: landscape) and (max-height: 520px) and (max-width: 950px)";
const DROP_RUN_MODE = "standard-60s";
const DROP_FOCUS_RUN_MODE = "focus-practice";
const DROP_TUNING_KEY = `standard-${OPEN_STRING_NOTES.join("-").toLowerCase()}`;
const INSTANT_RECALL_PROGRESS_CUTOFF = 0.3;
export const USE_HORIZONTAL_DEADLINE_STAGE = true;

type DropGameAction =
  | {
      type: "start";
      now: number;
      bestScore: number;
      stringSelection: DropStringSelection;
      practiceContext: DropPracticeContext;
      speedMode: DropSpeedMode;
      runFormat?: DropRunFormat;
      runMode?: "normal" | "focus";
      focusPool?: readonly DropFocusPoolCell[];
      adaptiveWeights?: CellNeedWeights | null;
      isHorizontalMode?: boolean;
    }
  | { type: "reset"; now: number }
  | { type: "tick"; now: number }
  | { type: "fret-click"; now: number; stringIndex: number; fret: number; note: Note }
  | { type: "clear-feedback"; id: number }
  | { type: "finish-miss-reveal"; id: number; now: number }
  | { type: "clear-stage-cue"; id: number };

function completeRun(state: DropGameState): DropGameState {
  return {
    ...state,
    status: "complete",
    fallingTargets: [],
    combo: 0,
    missReveal: null,
    timeLeftMs: Math.max(0, state.timeLeftMs),
  };
}

function resolveCorrectHit(
  state: DropGameState,
  activeTarget: DropTarget,
): DropGameState {
  return {
    ...state,
    fallingTargets: state.fallingTargets.filter((target) => target.id !== activeTarget.id),
  };
}

function applyScheduledStreamSpawn(state: DropGameState, now: number): DropGameState {
  const spawned = spawnStreamTarget({
    fallingTargets: state.fallingTargets,
    targetSeed: state.targetSeed,
    nextStreamSpawnAt: state.nextStreamSpawnAt,
    lastStreamNote: state.lastStreamNote,
    now,
    score: state.score,
    combo: state.combo,
    elapsedMs: now - state.runStartedAt,
    recentHitProgresses: state.recentHitProgresses,
    stringSelection: state.stringSelection,
    practiceContext: state.practiceContext,
    runMode: state.runMode,
    focusPool: state.focusPool,
    speedMode: state.speedMode,
    runFormat: state.runFormat,
    survivalResponseWindowMs: state.survivalResponseWindowMs,
    inputLocked: state.missReveal !== null,
    adaptiveWeights: state.adaptiveWeights,
  });

  if (!spawned) return state;

  return {
    ...state,
    fallingTargets: spawned.fallingTargets,
    targetSeed: spawned.targetSeed,
    nextStreamSpawnAt: spawned.nextStreamSpawnAt,
    lastStreamNote: spawned.lastStreamNote,
  };
}

function applyHorizontalTargetSpawn(state: DropGameState, now: number): DropGameState {
  if (state.fallingTargets.length > 0 || state.missReveal) return state;
  return applyScheduledStreamSpawn(state, now);
}

function applyStreamSpawn(state: DropGameState, now: number): DropGameState {
  return state.isHorizontalMode || state.runFormat === "survival"
    ? applyHorizontalTargetSpawn(state, now)
    : applyScheduledStreamSpawn(state, now);
}

function createFirstStreamTarget(
  now: number,
  stringSelection: DropStringSelection,
  practiceContext: DropPracticeContext,
  runMode: DropGameState["runMode"],
  focusPool: readonly DropFocusPoolCell[],
  speedMode: DropSpeedMode,
  runFormat: DropRunFormat,
  adaptiveWeights: CellNeedWeights | null = null,
): DropTarget {
  const durationOptions = {
    combo: 0,
    elapsedMs: 0,
    speedMode,
    ...(runFormat === "survival" ? { responseWindowMs: SURVIVAL_STARTING_RESPONSE_WINDOW_MS } : {}),
  };
  return runMode === "focus"
    ? makeFocusDropTarget(1, now, 0, focusPool, undefined, durationOptions)
    : makeDropTarget(1, now, 0, undefined, stringSelection, practiceContext, durationOptions, adaptiveWeights);
}

export function dropGameReducer(state: DropGameState, action: DropGameAction): DropGameState {
  switch (action.type) {
    case "start": {
      const runMode = action.runMode ?? "normal";
      const focusPool = action.focusPool ?? [];
      const isHorizontalMode = action.isHorizontalMode ?? true;
      const firstTarget = createFirstStreamTarget(
        action.now,
        action.stringSelection,
        action.practiceContext,
        runMode,
        focusPool,
        action.speedMode,
        action.runFormat ?? DEFAULT_DROP_RUN_FORMAT,
        runMode === "normal" ? action.adaptiveWeights ?? null : null,
      );
      return {
        ...createInitialDropState(action.now),
        status: "playing",
        fallingTargets: [firstTarget],
        targetSeed: 2,
        nextStreamSpawnAt: action.now + DROP_TARGET_STREAM_SPAWN_INTERVAL_MS,
        lastStreamNote: firstTarget.note,
        stringSelection: action.stringSelection,
        practiceContext: action.practiceContext,
        runMode,
        isHorizontalMode,
        speedMode: action.speedMode,
        runFormat: action.runFormat ?? DEFAULT_DROP_RUN_FORMAT,
        focusPool,
        adaptiveWeights: runMode === "normal" ? action.adaptiveWeights ?? null : null,
        bestScoreAtStart: action.bestScore,
      };
    }

    case "reset":
      return createInitialDropState(action.now);

    case "tick": {
      if (state.status !== "playing") return state;

      const timeLeftMs = runFormatUsesTimer(state.runFormat)
        ? Math.max(0, DROP_RUN_DURATION_MS - (action.now - state.runStartedAt))
        : state.timeLeftMs;
      let nextState: DropGameState = { ...state, now: action.now, timeLeftMs };

      if (state.missReveal) {
        return nextState;
      }

      if (runFormatUsesTimer(state.runFormat) && timeLeftMs <= 0) {
        return completeRun(nextState);
      }

      const activeTarget = getActiveFallingTarget(state.fallingTargets, action.now);
      if (activeTarget && getTargetProgress(activeTarget, action.now) >= 1) {
        const nextLives = runFormatMissRemovesLife(state.runFormat) ? state.lives - 1 : state.lives;
        nextState = {
          ...nextState,
          lives: nextLives,
          combo: 0,
          misses: state.misses + 1,
          fallingTargets: state.fallingTargets.filter((target) => target.id !== activeTarget.id),
          feedback: null,
          missReveal: {
            id: action.now,
            stringIndex: activeTarget.stringIndex,
            fret: activeTarget.fret,
            note: activeTarget.note,
            score: state.score,
            completesRun: runFormatMissRemovesLife(state.runFormat) && nextLives <= 0,
          },
          stageCue: {
            id: action.now,
            kind: "miss",
            note: activeTarget.note,
            message: `It was ${activeTarget.note}`,
          },
        };

        return nextState;
      }

      return applyStreamSpawn(nextState, action.now);
    }

    case "fret-click": {
      const playableTarget = getPlayableFallingTarget(state.fallingTargets, action.now, state.missReveal !== null);
      if (state.status !== "playing" || !playableTarget) return state;
      const hit = isMatchingFret(action.stringIndex, action.fret, playableTarget);
      const feedback: DropFeedback = {
        id: action.now,
        stringIndex: action.stringIndex,
        fret: action.fret,
        kind: hit ? "correct" : "wrong",
        note: action.note,
      };

      if (!hit) {
        return {
          ...state,
          now: action.now,
          combo: 0,
          wrong: state.wrong + 1,
          feedback,
          missReveal: null,
          stageCue: {
            id: action.now,
            kind: "wrong",
            note: playableTarget.note,
            message: getWrongFeedback(state.wrong + 1),
          },
        };
      }

      const nextCombo = state.combo + 1;
      const nextScore = state.score + 1;
      const hitProgress = getTargetProgress(playableTarget, action.now);
      const responseTimeMs = Math.max(0, action.now - playableTarget.startedAt);
      const recentHitProgresses = [...state.recentHitProgresses, hitProgress].slice(-6);
      const hitProgresses = [...state.hitProgresses, hitProgress];
      const tierUpMessage = state.runFormat === "survival" ? null : getPacingTierUpMessage(nextCombo);
      const survivalDifficulty = state.runFormat === "survival"
        ? applySurvivalCorrectAnswer({
          responseWindowMs: state.survivalResponseWindowMs,
          recentResponseRatios: state.recentSurvivalResponseRatios,
          successfulAnswers: state.correct,
        }, {
          responseTimeMs,
          availableResponseWindowMs: playableTarget.durationMs,
        })
        : null;
      const nextState: DropGameState = {
        ...state,
        now: action.now,
        score: nextScore,
        combo: nextCombo,
        correct: state.correct + 1,
        bestStreak: Math.max(state.bestStreak, nextCombo),
        recentHitProgresses,
        hitProgresses,
        survivalResponseWindowMs: survivalDifficulty?.responseWindowMs ?? state.survivalResponseWindowMs,
        recentSurvivalResponseRatios: survivalDifficulty?.recentResponseRatios ?? state.recentSurvivalResponseRatios,
        fastestSurvivalResponseMs: state.runFormat === "survival"
          ? Math.min(state.fastestSurvivalResponseMs ?? Number.POSITIVE_INFINITY, responseTimeMs)
          : state.fastestSurvivalResponseMs,
        feedback,
        missReveal: null,
        stageCue: {
          id: action.now,
          kind: tierUpMessage ? "tier-up" : "correct",
          note: playableTarget.note,
          message: tierUpMessage ?? getCorrectFeedback(nextCombo),
        },
      };

      return applyStreamSpawn(resolveCorrectHit(nextState, playableTarget), action.now);
    }

    case "clear-feedback":
      if (state.feedback?.id !== action.id) return state;
      return { ...state, feedback: null };

    case "finish-miss-reveal": {
      if (state.missReveal?.id !== action.id) return state;
      const shouldCompleteRun = state.missReveal.completesRun;
      const timeLeftMs = runFormatUsesTimer(state.runFormat)
        ? Math.max(0, DROP_RUN_DURATION_MS - (action.now - state.runStartedAt))
        : state.timeLeftMs;
      const nextState = { ...state, now: action.now, timeLeftMs, missReveal: null };
      if (shouldCompleteRun) return completeRun(nextState);
      if (runFormatUsesTimer(nextState.runFormat) && timeLeftMs <= 0) return completeRun(nextState);
      if (nextState.status !== "playing" || (runFormatMissRemovesLife(nextState.runFormat) && nextState.lives <= 0)) return nextState;
      return applyStreamSpawn(nextState, action.now);
    }

    case "clear-stage-cue":
      if (state.stageCue?.id !== action.id) return state;
      return { ...state, stageCue: null };

    default:
      return state;
  }
}

function getPracticeAnalyticsPayload(
  stringSelection: DropStringSelection,
  practiceContext: DropPracticeContext,
  runMode = DROP_RUN_MODE,
  speedMode?: DropSpeedMode,
  runFormat: DropRunFormat = DEFAULT_DROP_RUN_FORMAT,
): DropAnalyticsPayload {
  const normalizedPractice = normalizePracticeContext(practiceContext);
  const normalizedSelection = normalizeStringSelection(stringSelection);
  const selectedNotes = getSelectedPracticeNotes(normalizedPractice);
  const noteFocusMode = normalizedPractice.practiceType === "note-focus" ? "custom" : "all";
  const selectedNoteKey = noteFocusMode === "custom" ? selectedNotes.join("-").toLowerCase() : "all";
  const speedConfig = speedMode && runFormat === "timed-trial" ? getDropSpeedModeConfig(speedMode) : null;
  const practiceContextKey = [
    `mode:${runMode}`,
    `format:${runFormat}`,
    ...(speedConfig ? [`speed:${speedConfig.id}`] : []),
    `strings:${getStringSelectionKey(normalizedSelection)}`,
    `notes:${selectedNoteKey}`,
    `pool:${CURRENT_DROP_NOTE_POOL.id}`,
    `frets:${DROP_MIN_FRET}-${DROP_MAX_FRET}`,
    `tuning:${DROP_TUNING_KEY}`,
    `fluency:${DROP_FLUENCY_SCORE_VERSION}`,
    `targets:${DROP_TARGET_GENERATION_VERSION}`,
  ].join("|");

  return {
    runMode,
    runFormat,
    ...(speedConfig ? {
      speedMode: speedConfig.id,
      speedModeLabel: speedConfig.label,
      speedTargetDurationMs: speedConfig.targetDurationMs,
    } : {}),
    practiceContextKey,
    practiceContext: normalizedPractice.practiceType,
    selectedStringIndexes: normalizedSelection,
    selectedStringSet: getStringSelectionKey(normalizedSelection),
    stringSelectionLabel: getStringSelectionLabel(normalizedSelection),
    practiceType: normalizedPractice.practiceType,
    selectedNotes,
    selectedNotesKey: selectedNoteKey,
    noteFocusMode,
    selectedNoteSet: selectedNoteKey,
    noteContext: selectedNotes.join(","),
    notePool: CURRENT_DROP_NOTE_POOL.id,
    fretRange: `${DROP_MIN_FRET}-${DROP_MAX_FRET}`,
    tuning: DROP_TUNING_KEY,
    fluencyScoreVersion: DROP_FLUENCY_SCORE_VERSION,
    targetGenerationVersion: DROP_TARGET_GENERATION_VERSION,
  };
}

function getRunModeKey(runMode: "normal" | "focus"): string {
  return runMode === "focus" ? DROP_FOCUS_RUN_MODE : DROP_RUN_MODE;
}

function createDropRunId(runStartedAt: number): string {
  return `run-${Math.max(0, Math.round(runStartedAt))}`;
}

function createRunHistoryEntry({
  completedAt,
  fluencyScore,
  fluencyScoreLabel,
  score,
  accuracy,
  averageHitProgress,
  speedMode,
}: {
  completedAt: number;
  fluencyScore: number;
  fluencyScoreLabel: string;
  score: number;
  accuracy: number;
  averageHitProgress: number | null;
  speedMode: DropSpeedMode;
}): DropRunHistoryEntry {
  return {
    completedAt,
    fluencyScore,
    fluencyScoreLabel,
    notesFound: score,
    accuracy,
    speedMode,
    ...(averageHitProgress === null ? {} : { averageHitProgress }),
  };
}

export function FretboardDropGame({
  useHorizontalDeadlineStage = USE_HORIZONTAL_DEADLINE_STAGE,
}: {
  useHorizontalDeadlineStage?: boolean;
} = {}) {
  const [practiceContext, setPracticeContext] = useState<DropPracticeContext>(DEFAULT_DROP_PRACTICE_CONTEXT);
  const [speedMode, setSpeedMode] = useState<DropSpeedMode>(readDropSpeedMode);
  const [runFormat, setRunFormat] = useState<DropRunFormat>(readDropRunFormat);
  const [bestScore, setBestScore] = useState(() => readBestDropScore(DEFAULT_DROP_STRING_SELECTION, DEFAULT_DROP_PRACTICE_CONTEXT, speedMode, runFormat));
  const [bestFluencyScore, setBestFluencyScore] = useState(() => readBestFluencyScore(DEFAULT_DROP_STRING_SELECTION, DEFAULT_DROP_PRACTICE_CONTEXT, speedMode, runFormat));
  const [stringSelection, setStringSelection] = useState<DropStringSelection>(DEFAULT_DROP_STRING_SELECTION);
  const [showQuickPeekNotes, setShowQuickPeekNotes] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [noteSoundEnabled, setNoteSoundEnabled] = useState(readNoteSoundEnabled);
  const [state, dispatch] = useReducer(dropGameReducer, undefined, () => createInitialDropState(performance.now()));
  const promptSizePx = useDropPromptSizePx();
  const isWarmSurface = state.status === "start" || state.status === "complete";
  const shellScrollable = state.status !== "playing";
  const completedRunTrackedRef = useRef<number | null>(null);
  const missProgressRecordedRef = useRef<number | null>(null);

  const inputLocked = state.missReveal !== null;
  const activeTarget = useMemo(
    () => getActiveFallingTarget(state.fallingTargets, state.now),
    [state.fallingTargets, state.now],
  );
  const playableTarget = useMemo(
    () => getPlayableFallingTarget(state.fallingTargets, state.now, inputLocked),
    [inputLocked, state.fallingTargets, state.now],
  );
  const visibleTargetContexts = useMemo(
    () => getFallingTargetVisibleContexts(state.fallingTargets, state.now, playableTarget?.id ?? null),
    [playableTarget?.id, state.fallingTargets, state.now],
  );
  const result = useMemo<DropGameResult | null>(() => {
    if (state.status !== "complete") return null;
    const accuracy = calculateAccuracy(state.correct, state.wrong, state.misses);
    const fluencyScore = calculateFluencyScore({
      correct: state.correct,
      accuracy,
      bestStreak: state.bestStreak,
      misses: state.misses,
      wrong: state.wrong,
      hitProgresses: state.hitProgresses,
    });
    const previousBestFluency = readBestFluencyScore(state.stringSelection, state.practiceContext, state.speedMode, state.runFormat);
    const fluencyScoreLabel = getFluencyScoreLabel(fluencyScore);
    const averageHitProgress = getAverageHitProgress(state.hitProgresses);
    const practiceContextKey = String(getPracticeAnalyticsPayload(state.stringSelection, state.practiceContext, getRunModeKey(state.runMode), state.speedMode, state.runFormat).practiceContextKey);
    const currentHistoryEntry = createRunHistoryEntry({
      completedAt: Date.now(),
      fluencyScore,
      fluencyScoreLabel,
      score: state.score,
      accuracy,
      averageHitProgress,
      speedMode: state.speedMode,
    });
    return {
      score: state.score,
      fluencyScore,
      accuracy,
      bestStreak: state.bestStreak,
      misses: state.misses,
      wrong: state.wrong,
      correct: state.correct,
      averageHitProgress,
      trend: getLastFiveTrend([...getRunHistoryForContext(practiceContextKey), currentHistoryEntry]),
      isNewPersonalBest: isNewDropPersonalBest({
        score: state.score,
        bestScore: state.bestScoreAtStart,
      }),
      isNewFluencyBest: fluencyScore > previousBestFluency,
      runMode: state.runMode,
      runFormat: state.runFormat,
      speedMode: state.speedMode,
      focusPoolSize: state.focusPool.length,
      survivalDurationMs: Math.max(0, state.now - state.runStartedAt),
      fastestSurvivalResponseMs: state.fastestSurvivalResponseMs,
    };
  }, [state]);

  useEffect(() => {
    trackDropEvent("app_opened");
  }, []);

  useEffect(() => {
    if (state.status !== "playing") return undefined;

    let frame = 0;
    const tick = (now: number) => {
      dispatch({ type: "tick", now });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state.status]);

  useEffect(() => {
    if (!state.feedback) return undefined;
    const feedbackId = state.feedback.id;
    const timer = window.setTimeout(() => {
      dispatch({ type: "clear-feedback", id: feedbackId });
    }, 360);
    return () => window.clearTimeout(timer);
  }, [state.feedback]);

  useEffect(() => {
    if (!state.missReveal) return undefined;
    const revealId = state.missReveal.id;
    if (missProgressRecordedRef.current !== revealId) {
      missProgressRecordedRef.current = revealId;
      const missReveal = state.missReveal;
      recordCellProgressSafely(() => recordMissedTargetCellProgress(missReveal, new Date()));
    }
    const timer = window.setTimeout(() => {
      dispatch({ type: "finish-miss-reveal", id: revealId, now: performance.now() });
    }, 520);
    return () => window.clearTimeout(timer);
  }, [state.missReveal]);

  useEffect(() => {
    if (!state.stageCue) return undefined;
    const cueId = state.stageCue.id;
    const delayMs = state.stageCue.kind === "tier-up" ? 900 : 520;
    const timer = window.setTimeout(() => {
      dispatch({ type: "clear-stage-cue", id: cueId });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [state.stageCue]);

  useEffect(() => {
    if (state.status !== "complete") return;
    const latestBest = readBestDropScore(state.stringSelection, state.practiceContext, state.speedMode, state.runFormat);
    const latestFluencyBest = readBestFluencyScore(state.stringSelection, state.practiceContext, state.speedMode, state.runFormat);
    const accuracy = calculateAccuracy(state.correct, state.wrong, state.misses);
    const fluencyScore = calculateFluencyScore({
      correct: state.correct,
      accuracy,
      bestStreak: state.bestStreak,
      misses: state.misses,
      wrong: state.wrong,
      hitProgresses: state.hitProgresses,
    });
    const fluencyScoreLabel = getFluencyScoreLabel(fluencyScore);
    const survivalDurationMs = Math.max(0, Math.round(state.now - state.runStartedAt));
    const isNewPersonalBest = isNewDropPersonalBest({
      score: state.score,
      bestScore: latestBest,
    });
    const isNewFluencyBest = fluencyScore > latestFluencyBest;

    if (completedRunTrackedRef.current !== state.runStartedAt) {
      completedRunTrackedRef.current = state.runStartedAt;
      const practicePayload = getPracticeAnalyticsPayload(state.stringSelection, state.practiceContext, getRunModeKey(state.runMode), state.speedMode, state.runFormat);
      const practiceContextKey = String(practicePayload.practiceContextKey);
      const averageHitProgress = getAverageHitProgress(state.hitProgresses);
      appendCompletedRunToHistory(practiceContextKey, createRunHistoryEntry({
        completedAt: Date.now(),
        fluencyScore,
        fluencyScoreLabel,
        score: state.score,
        accuracy,
        averageHitProgress,
        speedMode: state.speedMode,
      }));
      const completedRunCounters = recordCompletedDropRunCounters({
        practiceContextKey,
        fluencyScore,
      });
      const motivation = getResultsMotivation({
        fluencyScore,
        rawScore: state.score,
        rawBestScore: latestBest,
        accuracy,
        misses: state.misses,
        wrong: state.wrong,
        isNewFluencyBest,
        isNewRawBest: isNewPersonalBest,
        practiceLabel: getPracticeLabel(state.stringSelection, state.practiceContext),
        averageHitProgress,
      });
      const runPayload = {
        ...practicePayload,
        ...completedRunCounters,
        runId: createDropRunId(state.runStartedAt),
        score: state.score,
        rawScore: state.score,
        notesFound: state.score,
        fluencyScore,
        fluencyLabel: fluencyScoreLabel,
        fluencyScoreVersion: DROP_FLUENCY_SCORE_VERSION,
        targetGenerationVersion: DROP_TARGET_GENERATION_VERSION,
        accuracy,
        accuracyPct: accuracy,
        bestStreak: state.bestStreak,
        maxStreak: state.bestStreak,
        misses: state.misses,
        missCount: state.misses,
        wrong: state.wrong,
        wrongCount: state.wrong,
        correct: state.correct,
        instantRecallCount: state.hitProgresses.filter((hitProgress) => hitProgress <= INSTANT_RECALL_PROGRESS_CUTOFF).length,
        completionReason: state.runFormat === "timed-trial" ? "time-expired" : "three-misses",
        actualRunDurationSec: Math.max(0, Math.round((state.now - state.runStartedAt) / 100) / 10),
        newBestForContext: isNewFluencyBest,
        previousBestFluencyForContext: latestFluencyBest,
        smartReplayPromptType: motivation.type,
        smartReplayPromptTextId: motivation.textId,
        distanceToNextFluencyLabel: motivation.distanceToNextFluencyLabel,
        nextFluencyLabel: motivation.nextFluencyLabel,
        isNewPersonalBest,
        isNewFluencyBest,
        durationMs: survivalDurationMs,
      };
      trackDropEvent("run_completed", runPayload);
    }

    if (state.score > latestBest) {
      writeBestDropScore(state.score, state.stringSelection, state.practiceContext, state.speedMode, state.runFormat);
      setBestScore(state.score);
    } else {
      setBestScore(latestBest);
    }

    if (fluencyScore > latestFluencyBest) {
      writeBestFluencyScore(fluencyScore, state.stringSelection, state.practiceContext, state.speedMode, state.runFormat);
      setBestFluencyScore(fluencyScore);
    } else {
      setBestFluencyScore(latestFluencyBest);
    }
  }, [state.bestStreak, state.correct, state.focusPool.length, state.hitProgresses, state.misses, state.now, state.practiceContext, state.runFormat, state.runMode, state.runStartedAt, state.score, state.speedMode, state.status, state.stringSelection, state.wrong]);

  function handleStringSelectionChange(nextSelection: DropStringSelection) {
    const selected = normalizeStringSelection(nextSelection);
    setStringSelection(selected);
    setBestScore(readBestDropScore(selected, practiceContext, speedMode, runFormat));
    setBestFluencyScore(readBestFluencyScore(selected, practiceContext, speedMode, runFormat));
    trackDropEvent("practice_settings_changed", {
      ...getPracticeAnalyticsPayload(selected, practiceContext, DROP_RUN_MODE, speedMode, runFormat),
      changedSetting: "practice_strings",
    });
  }

  function handlePracticeContextChange(nextPracticeContext: DropPracticeContext) {
    const normalizedPractice = normalizePracticeContext(nextPracticeContext);
    setPracticeContext(normalizedPractice);
    setBestScore(readBestDropScore(stringSelection, normalizedPractice, speedMode, runFormat));
    setBestFluencyScore(readBestFluencyScore(stringSelection, normalizedPractice, speedMode, runFormat));
    trackDropEvent("practice_settings_changed", {
      ...getPracticeAnalyticsPayload(stringSelection, normalizedPractice, DROP_RUN_MODE, speedMode, runFormat),
      changedSetting: "practice_notes",
    });
  }

  function handleSpeedModeChange(nextSpeedMode: DropSpeedMode) {
    setSpeedMode(nextSpeedMode);
    writeDropSpeedMode(nextSpeedMode);
    setBestScore(readBestDropScore(stringSelection, practiceContext, nextSpeedMode, runFormat));
    setBestFluencyScore(readBestFluencyScore(stringSelection, practiceContext, nextSpeedMode, runFormat));
    trackDropEvent("practice_settings_changed", {
      ...getPracticeAnalyticsPayload(stringSelection, practiceContext, DROP_RUN_MODE, nextSpeedMode, runFormat),
      changedSetting: "speed_mode",
    });
  }

  function handleRunFormatChange(nextRunFormat: DropRunFormat) {
    setRunFormat(nextRunFormat);
    writeDropRunFormat(nextRunFormat);
    setBestScore(readBestDropScore(stringSelection, practiceContext, speedMode, nextRunFormat));
    setBestFluencyScore(readBestFluencyScore(stringSelection, practiceContext, speedMode, nextRunFormat));
    trackDropEvent("practice_settings_changed", {
      ...getPracticeAnalyticsPayload(stringSelection, practiceContext, DROP_RUN_MODE, speedMode, nextRunFormat),
      changedSetting: "run_format",
    });
  }

  function startRun(
    selectionOverride?: DropStringSelection,
    runFormatOverride: DropRunFormat = runFormat,
    speedModeOverride: DropSpeedMode = speedMode,
    practiceContextOverride: DropPracticeContext = practiceContext,
  ) {
    void unlockNoteAudio();
    const runSelection = normalizeStringSelection(selectionOverride ?? stringSelection);
    const runPracticeContext = normalizePracticeContext(practiceContextOverride);
    const latestBest = readBestDropScore(runSelection, runPracticeContext, speedModeOverride, runFormatOverride);
    const latestFluencyBest = readBestFluencyScore(runSelection, runPracticeContext, speedModeOverride, runFormatOverride);
    const now = performance.now();
    setShowQuickPeekNotes(false);
    setShowStats(false);
    setStringSelection(runSelection);
    setPracticeContext(runPracticeContext);
    setBestScore(latestBest);
    setBestFluencyScore(latestFluencyBest);
    completedRunTrackedRef.current = null;
    missProgressRecordedRef.current = null;
    dispatch({
      type: "start",
      now,
      bestScore: latestBest,
      stringSelection: runSelection,
      practiceContext: runPracticeContext,
      speedMode: speedModeOverride,
      runFormat: runFormatOverride,
      adaptiveWeights: buildCellNeedWeights(readCellProgressRecordsSync()),
      isHorizontalMode: useHorizontalDeadlineStage,
    });
    trackDropEvent("run_started", {
      ...getPracticeAnalyticsPayload(runSelection, runPracticeContext, DROP_RUN_MODE, speedModeOverride, runFormatOverride),
      runId: createDropRunId(now),
      bestScoreAtStart: latestBest,
      bestFluencyScoreAtStart: latestFluencyBest,
      fluencyScoreVersion: DROP_FLUENCY_SCORE_VERSION,
      targetGenerationVersion: DROP_TARGET_GENERATION_VERSION,
    });
  }

  function startFocusPractice(
    focusPool: readonly DropFocusPoolCell[],
    runFormatOverride: DropRunFormat = runFormat,
    speedModeOverride: DropSpeedMode = speedMode,
  ) {
    if (focusPool.length === 0) return;
    void unlockNoteAudio();
    const runSelection = normalizeStringSelection(
      ALL_DROP_STRING_INDEXES.filter((stringIndex) => focusPool.some((cell) => cell.stringIndex === stringIndex)),
    );
    const focusNotes = normalizePracticeNotes(CURRENT_DROP_NOTE_POOL.notes.filter((note) => focusPool.some((cell) => cell.note === note)));
    const runPracticeContext = normalizePracticeContext({
      practiceType: "note-focus",
      selectedNotes: focusNotes,
    });
    const latestBest = readBestDropScore(runSelection, runPracticeContext, speedModeOverride, runFormatOverride);
    const latestFluencyBest = readBestFluencyScore(runSelection, runPracticeContext, speedModeOverride, runFormatOverride);
    const now = performance.now();
    setShowQuickPeekNotes(false);
    setShowStats(false);
    setStringSelection(runSelection);
    setPracticeContext(runPracticeContext);
    setBestScore(latestBest);
    setBestFluencyScore(latestFluencyBest);
    completedRunTrackedRef.current = null;
    missProgressRecordedRef.current = null;
    dispatch({
      type: "start",
      now,
      bestScore: latestBest,
      stringSelection: runSelection,
      practiceContext: runPracticeContext,
      speedMode: speedModeOverride,
      runFormat: runFormatOverride,
      runMode: "focus",
      focusPool,
      isHorizontalMode: useHorizontalDeadlineStage,
    });
    trackDropEvent("run_started", {
      ...getPracticeAnalyticsPayload(runSelection, runPracticeContext, DROP_FOCUS_RUN_MODE, speedModeOverride, runFormatOverride),
      runId: createDropRunId(now),
      bestScoreAtStart: latestBest,
      bestFluencyScoreAtStart: latestFluencyBest,
      fluencyScoreVersion: DROP_FLUENCY_SCORE_VERSION,
      targetGenerationVersion: DROP_TARGET_GENERATION_VERSION,
      focusPoolSize: focusPool.length,
    });
  }

  function toggleQuickPeek() {
    if (!showQuickPeekNotes) {
      trackDropEvent("quick_peek_used", getPracticeAnalyticsPayload(stringSelection, practiceContext, DROP_RUN_MODE, speedMode, runFormat));
    }
    setShowQuickPeekNotes((isVisible) => !isVisible);
  }

  function goHome() {
    const now = performance.now();
    setShowQuickPeekNotes(false);
    setShowStats(false);
    missProgressRecordedRef.current = null;
    dispatch({ type: "reset", now });
  }

  function handleFretClick(stringIndex: number, fret: number) {
    const now = performance.now();
    const clickedStringIndex = stringIndex as DropStringIndex;
    const playableTarget = getPlayableFallingTarget(state.fallingTargets, now);
    const isCorrectClick = Boolean(playableTarget && playableTarget.stringIndex === stringIndex && isMatchingFret(stringIndex, fret, playableTarget));
    if (noteSoundEnabled && playableTarget) {
      if (isCorrectClick) playFretboardNote({ stringIndex: clickedStringIndex, fret });
      else playWrongBuzz();
    }
    if (state.status === "playing" && playableTarget) {
      if (isCorrectClick) {
        recordCellProgressSafely(() => recordCorrectTargetCellProgress(playableTarget, getTargetProgress(playableTarget, now), new Date()));
      } else {
        recordCellProgressSafely(() => recordWrongTargetCellProgress(playableTarget, fret, new Date(), undefined, clickedStringIndex));
      }
    }
    dispatch({
      type: "fret-click",
      now,
      stringIndex,
      fret,
      note: getNoteAtFret(stringIndex, fret),
    });
  }

  function handleNoteSoundChange(isEnabled: boolean) {
    setNoteSoundEnabled(isEnabled);
    writeNoteSoundEnabled(isEnabled);
    if (isEnabled) {
      void unlockNoteAudio();
    }
  }

  return (
    <div className="min-h-[var(--mode-viewport-h,100dvh)] bg-[#080a0f] text-slate-50">
      <div
        className={`min-h-[var(--mode-viewport-h,100dvh)] ${isWarmSurface
            ? "bg-[radial-gradient(circle_at_50%_0%,rgba(245,158,11,0.24),transparent_34%),radial-gradient(circle_at_50%_100%,rgba(120,53,15,0.22),transparent_40%),linear-gradient(180deg,rgba(14,165,233,0.035),transparent_36%)]"
            : "bg-[radial-gradient(circle_at_50%_0%,rgba(245,158,11,0.18),transparent_30%),linear-gradient(180deg,rgba(14,165,233,0.08),transparent_40%)]"
          }`}
      >
        <div className={`drop-app-shell mx-auto flex min-h-[var(--mode-viewport-h,100dvh)] max-w-7xl flex-col px-3 py-3 sm:px-5 sm:py-4${shellScrollable ? " drop-app-shell--scrollable" : ""}`}>
          {state.status === "start" && showStats ? (
            <FretboardDropStats
              onBack={() => setShowStats(false)}
              onPlay={() => {
                setShowStats(false);
                startRun();
              }}
              onStartFocusPractice={startFocusPractice}
            />
          ) : state.status === "start" ? (
            <DropStartScreen
              bestScore={bestScore}
              stringSelection={stringSelection}
              practiceContext={practiceContext}
              speedMode={speedMode}
              runFormat={runFormat}
              showQuickPeekNotes={showQuickPeekNotes}
              noteSoundEnabled={noteSoundEnabled}
              onStart={startRun}
              onQuickPeekToggle={toggleQuickPeek}
              onNoteSoundChange={handleNoteSoundChange}
              onPracticeContextChange={handlePracticeContextChange}
              onStringSelectionChange={handleStringSelectionChange}
              onSpeedModeChange={handleSpeedModeChange}
              onRunFormatChange={handleRunFormatChange}
              onOpenStats={() => setShowStats(true)}
            />
          ) : state.status === "complete" && result ? (
            <DropGameResults
              result={result}
              bestScore={bestScore}
              bestFluencyScore={bestFluencyScore}
              stringSelection={state.stringSelection}
              practiceContext={state.practiceContext}
              onHome={goHome}
              onDrillWeakSpots={(pool) => startFocusPractice(pool, result.runFormat, result.speedMode)}
              onBackToStats={() => {
                const now = performance.now();
                setShowQuickPeekNotes(false);
                setShowStats(true);
                missProgressRecordedRef.current = null;
                dispatch({ type: "reset", now });
              }}
              onTryAgain={() => {
                trackDropEvent("play_again_clicked", {
                  ...getPracticeAnalyticsPayload(state.stringSelection, state.practiceContext, getRunModeKey(result.runMode), result.speedMode, result.runFormat),
                  previousScore: result.score,
                  previousFluencyScore: result.fluencyScore,
                  fluencyScoreVersion: DROP_FLUENCY_SCORE_VERSION,
                  previousRunWasPersonalBest: result.isNewPersonalBest,
                  previousRunWasFluencyBest: result.isNewFluencyBest,
                });
                if (result.runMode === "focus") {
                  startFocusPractice(state.focusPool, result.runFormat, result.speedMode);
                } else {
                  startRun(state.stringSelection, result.runFormat, result.speedMode, state.practiceContext);
                }
              }}
            />
          ) : (
            <div className="drop-game-run flex min-h-0 flex-1 flex-col gap-3">
              <DropGameHud
                score={state.score}
                combo={state.combo}
                lives={state.lives}
                timeLeftMs={state.timeLeftMs}
                runFormat={state.runFormat}
                bestScore={Math.max(bestScore, state.score)}
                stringSelection={state.stringSelection}
                practiceContext={state.practiceContext}
                targetDurationMs={playableTarget?.durationMs ?? activeTarget?.durationMs ?? null}
                runMode={state.runMode}
                speedMode={state.speedMode}
                focusPoolSize={state.focusPool.length}
                onHome={goHome}
              />
              <div className={`drop-game-field grid min-h-0 flex-1 gap-2 ${useHorizontalDeadlineStage
                  ? "content-end lg:grid-rows-[minmax(120px,0.26fr)_minmax(0,1fr)]"
                  : "lg:grid-rows-[minmax(280px,0.55fr)_minmax(0,1fr)]"
                }`}>
                {useHorizontalDeadlineStage ? (
                  <HorizontalDeadlineStage
                    cue={state.stageCue}
                    fallingTargets={state.fallingTargets}
                    animationTime={state.now}
                    activeTargetId={playableTarget?.id ?? null}
                    combo={state.combo}
                    stringSelection={state.stringSelection}
                    practiceContext={state.practiceContext}
                    targetSizePx={promptSizePx}
                  />
                ) : (
                  <DropStage
                    cue={state.stageCue}
                    fallingTargets={state.fallingTargets}
                    animationTime={state.now}
                    activeTargetId={playableTarget?.id ?? null}
                    combo={state.combo}
                    stringSelection={state.stringSelection}
                    practiceContext={state.practiceContext}
                    targetHeightPx={promptSizePx}
                  />
                )}
                <div className="drop-fretboard-wrap relative">
                  <div className="pointer-events-none absolute -top-2 left-1/2 z-10 h-4 w-px -translate-x-1/2 bg-cyan-200/45 shadow-[0_0_16px_rgba(103,232,249,0.55)]" />
                  <DropGameFretboard
                    visibleTargets={visibleTargetContexts}
                    stringSelection={state.stringSelection}
                    feedback={state.feedback}
                    missReveal={state.missReveal}
                    onFretClick={handleFretClick}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function usePhoneLandscape(): boolean {
  const getMatches = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia(PHONE_LANDSCAPE_MEDIA_QUERY).matches;
  };
  const [isPhoneLandscape, setIsPhoneLandscape] = useState(getMatches);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mediaQuery = window.matchMedia(PHONE_LANDSCAPE_MEDIA_QUERY);
    const update = () => {
      setIsPhoneLandscape(mediaQuery.matches);
    };

    update();
    mediaQuery.addEventListener("change", update);
    return () => mediaQuery.removeEventListener("change", update);
  }, []);

  return isPhoneLandscape;
}

function useDropPromptSizePx(): number {
  const isPhoneLandscape = usePhoneLandscape();
  return isPhoneLandscape ? DROP_PROMPT_COMPACT_SIZE_PX : DROP_PROMPT_SIZE_PX;
}

function DropStage({
  cue,
  fallingTargets,
  animationTime,
  activeTargetId,
  combo,
  stringSelection,
  practiceContext,
  targetHeightPx,
}: {
  cue: DropStageCue | null;
  fallingTargets: readonly DropTarget[];
  animationTime: number;
  activeTargetId: number | null;
  combo: number;
  stringSelection: DropStringSelection;
  practiceContext: DropPracticeContext;
  targetHeightPx: number;
}) {
  const cueClass =
    cue?.kind === "correct"
      ? "border-amber-200/80 shadow-[0_0_56px_rgba(251,191,36,0.32)_inset,0_0_24px_rgba(251,191,36,0.14)]"
      : cue?.kind === "wrong"
        ? "border-red-300/45 shadow-[0_0_32px_rgba(248,113,113,0.16)_inset]"
        : cue?.kind === "miss"
          ? "border-red-300/75 shadow-[0_0_54px_rgba(248,113,113,0.28)_inset,0_0_18px_rgba(248,113,113,0.16)]"
          : "border-cyan-300/20 shadow-[0_0_60px_rgba(14,165,233,0.12)_inset]";
  const stageCueText = `Focus: ${getPracticeLabel(stringSelection, practiceContext)}`;

  return (
    <div className={`drop-stage relative min-h-[430px] overflow-hidden rounded-lg border bg-slate-950/88 transition-colors duration-150 sm:min-h-[500px] lg:min-h-[56vh] ${cueClass}`}>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(14,165,233,0.08),transparent_42%),radial-gradient(circle_at_18%_68%,rgba(245,158,11,0.05),transparent_34%),radial-gradient(circle_at_82%_62%,rgba(14,165,233,0.05),transparent_34%)]" />
      <div className="absolute left-3 top-3 rounded-full border border-cyan-200/20 bg-cyan-200/10 px-3 py-1 text-xs font-medium text-cyan-100">
        {stageCueText}
      </div>
      {combo >= 3 ? (
        <div className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-amber-100/45 bg-amber-300/18 px-3 py-1 text-xs font-semibold text-amber-100">
          <Zap className="h-3.5 w-3.5 fill-amber-200/45" />
          {combo} streak
        </div>
      ) : null}
      {fallingTargets.map((target) => {
        const isActive = target.id === activeTargetId;
        const progress = getTargetProgress(target, animationTime);
        const isFinalSecond = isActive && target.durationMs * getPromptTimeRemaining(progress) <= 1_000;
        return (
          <NotePrompt
            key={target.id}
            note={target.note}
            progress={progress}
            stringIndex={target.stringIndex}
            promptSizePx={targetHeightPx}
            isActive={isActive}
            isFinalSecond={isFinalSecond}
            stageXPercent={target.stageXPercent}
            stageYPercent={target.stageYPercent}
          />
        );
      })}
      {cue?.kind === "correct" || cue?.kind === "tier-up" ? <HitBurst key={cue.id} /> : null}
      {cue?.kind === "miss" ? (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(248,113,113,0.16),transparent_42%)]" />
      ) : null}
      {cue && cue.kind !== "miss" ? <StageCue cue={cue} /> : null}
    </div>
  );
}

function StageCue({ cue }: { cue: DropStageCue }) {
  const Icon = cue.kind === "tier-up" ? Zap : cue.kind === "correct" ? Check : cue.kind === "wrong" ? X : null;
  const className =
    cue.kind === "tier-up"
      ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
      : cue.kind === "correct"
        ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
        : cue.kind === "wrong"
          ? "border-red-200/55 bg-red-400/14 text-red-50"
          : "border-red-200/70 bg-red-400/18 text-red-50 shadow-[0_0_28px_rgba(248,113,113,0.14)]";
  const positionClass = cue.kind === "tier-up" ? "top-[30%] text-base sm:text-lg" : "top-[58%] text-sm";

  return (
    <div className={`absolute left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border px-4 py-2 font-black shadow-2xl backdrop-blur-sm ${positionClass} ${className}`}>
      {Icon ? <Icon className="h-4 w-4" /> : null}
      {cue.message}
    </div>
  );
}

function HitBurst() {
  return (
    <div className="pointer-events-none absolute left-1/2 top-[58%] z-10 h-28 w-28 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
      <div className="absolute inset-5 rounded-full border border-amber-100/60 bg-amber-200/10 animate-ping" />
      <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-100/35 bg-[radial-gradient(circle,rgba(253,230,138,0.28),transparent_68%)] shadow-[0_0_30px_rgba(251,191,36,0.22)]" />
      <span className="absolute left-1/2 top-2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-amber-100 shadow-[0_0_12px_rgba(254,243,199,0.8)]" />
      <span className="absolute right-5 top-7 h-1.5 w-1.5 rounded-full bg-cyan-100 shadow-[0_0_12px_rgba(165,243,252,0.7)]" />
      <span className="absolute bottom-7 left-5 h-1.5 w-1.5 rounded-full bg-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.7)]" />
      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-amber-100/45 bg-slate-950/72 px-2 py-0.5 text-xs font-semibold text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.18)]">
        +1
      </span>
    </div>
  );
}

function DropStartScreen({
  bestScore,
  stringSelection,
  practiceContext,
  speedMode,
  runFormat,
  showQuickPeekNotes,
  noteSoundEnabled,
  onStart,
  onQuickPeekToggle,
  onNoteSoundChange,
  onPracticeContextChange,
  onStringSelectionChange,
  onSpeedModeChange,
  onRunFormatChange,
  onOpenStats,
}: {
  bestScore: number;
  stringSelection: DropStringSelection;
  practiceContext: DropPracticeContext;
  speedMode: DropSpeedMode;
  runFormat: DropRunFormat;
  showQuickPeekNotes: boolean;
  noteSoundEnabled: boolean;
  onStart: () => void;
  onQuickPeekToggle: () => void;
  onNoteSoundChange: (isEnabled: boolean) => void;
  onPracticeContextChange: (practiceContext: DropPracticeContext) => void;
  onStringSelectionChange: (stringSelection: DropStringSelection) => void;
  onSpeedModeChange: (speedMode: DropSpeedMode) => void;
  onRunFormatChange: (runFormat: DropRunFormat) => void;
  onOpenStats: () => void;
}) {
  const practiceLabel = getPracticeLabel(stringSelection, practiceContext);
  const normalizedPractice = normalizePracticeContext(practiceContext);
  const currentRunLabel = formatPracticeNoteLabel(normalizedPractice);
  const isPhoneLandscape = usePhoneLandscape();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const showSetupDetails = !isPhoneLandscape || detailsOpen;

  const hasPracticeHistory = useMemo(() => readCellProgressRecordsSync().length > 0, []);

  function handleQuickPeekToggle() {
    if (isPhoneLandscape && !showQuickPeekNotes) {
      setDetailsOpen(true);
    }
    onQuickPeekToggle();
  }

  return (
    <div className="drop-start-screen flex min-h-0 flex-1 items-center justify-center py-8">
      <div className="drop-start-panel w-full max-w-3xl text-center">
        <h1 className="drop-start-title text-4xl font-extrabold text-white sm:text-5xl">Fretboard Drop</h1>
        <p className="drop-start-subtitle mx-auto mt-3 max-w-md text-sm text-slate-400 sm:text-base">
          Read the note, find it on the fretboard, and answer before the pick reaches the line.
        </p>
        <StringPracticeSelector value={stringSelection} onChange={onStringSelectionChange} />
        <NoteFocusSelector value={practiceContext} onChange={onPracticeContextChange} />
        <RunFormatSelector value={runFormat} onChange={onRunFormatChange} />
        {runFormat === "timed-trial" ? (
          <SpeedModeSelector value={speedMode} onChange={onSpeedModeChange} />
        ) : null}
        {isPhoneLandscape ? (
          <button
            type="button"
            onClick={() => setDetailsOpen((isOpen) => !isOpen)}
            aria-expanded={detailsOpen}
            className="drop-start-details-toggle mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold border-white/12 text-slate-200 transition hover:border-white/30 hover:bg-white/[0.04] hover:text-white"
          >
            <Info className="h-4 w-4" />
            {detailsOpen ? "Hide details" : "Show details"}
          </button>
        ) : null}
        {showSetupDetails ? (
          <>
            <p className="drop-start-helper mt-4 text-sm font-semibold text-slate-400">
              {showQuickPeekNotes ? "Notes hide when the run starts." : "New to these strings? Peek at the notes, then start from memory."}
            </p>
            {showQuickPeekNotes ? (
              <p className="drop-start-current-run mt-2 text-sm font-semibold text-amber-100/72">Current run: {currentRunLabel}</p>
            ) : null}
            <StartFretboardPreview stringSelection={stringSelection} practiceContext={practiceContext} showNotes={showQuickPeekNotes} />
          </>
        ) : null}
        <p className="drop-start-meta mt-7 text-sm font-medium text-slate-400">
          {runFormat === "timed-trial" ? "60 seconds" : "3 lives"}
          <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
          frets 0–11
          <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
          {practiceLabel} best <span className="fd-numeric font-semibold text-amber-200">{bestScore}</span>
        </p>
        {hasPracticeHistory ? (
          <p className="mt-2 text-xs text-slate-500">Adaptive: positions you miss or answer slowly come up more often.</p>
        ) : null}
        <div className="drop-start-actions mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onStart()}
            className="drop-start-primary inline-flex min-h-14 items-center justify-center gap-2 rounded-lg bg-amber-300 px-10 text-lg font-bold text-slate-950 shadow-[0_8px_20px_-8px_rgba(251,191,36,0.55)] transition hover:bg-amber-200"
          >
            <Zap className="h-5 w-5" />
            Start Run
          </button>
          <button
            type="button"
            onClick={handleQuickPeekToggle}
            className="drop-start-secondary inline-flex min-h-12 items-center justify-center rounded-lg border px-5 text-sm font-semibold border-white/12 text-slate-200 transition hover:border-white/30 hover:bg-white/[0.04] hover:text-white"
          >
            {showQuickPeekNotes ? "Hide Notes" : "Quick Peek Notes"}
          </button>
          <button
            type="button"
            onClick={onOpenStats}
            className="drop-start-secondary inline-flex min-h-12 items-center justify-center rounded-lg border px-5 text-sm font-semibold border-white/12 text-slate-200 transition hover:border-white/30 hover:bg-white/[0.04] hover:text-white"
          >
            Stats
          </button>
          <button
            type="button"
            onClick={() => onNoteSoundChange(!noteSoundEnabled)}
            aria-pressed={noteSoundEnabled}
            className={`drop-sound-toggle inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition hover:bg-white/[0.05] ${noteSoundEnabled
                ? "text-slate-300 hover:text-white"
                : "text-slate-500 hover:text-slate-200"
              }`}
          >
            {noteSoundEnabled ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
            Sound {noteSoundEnabled ? "On" : "Off"}
          </button>
        </div>
      </div>
    </div>
  );
}

function StartFretboardPreview({
  stringSelection,
  practiceContext,
  showNotes,
}: {
  stringSelection: DropStringSelection;
  practiceContext: DropPracticeContext;
  showNotes: boolean;
}) {
  const frets = Array.from({ length: DROP_MAX_FRET - DROP_MIN_FRET + 1 }, (_, index) => index + DROP_MIN_FRET);
  const selectedStrings = normalizeStringSelection(stringSelection);
  const playableNotes = getSelectedPracticeNotes(practiceContext);

  return (
    <div className="drop-start-preview mx-auto mt-8 max-w-3xl overflow-hidden rounded-lg border border-cyan-200/18 bg-[#2d1d12] p-2 text-left shadow-[0_-18px_52px_rgba(0,0,0,0.35)_inset,0_0_28px_rgba(14,165,233,0.06)]">
      <PreviewFretNumberRow frets={frets} />
      <div className="grid h-3 grid-cols-[4rem_repeat(12,minmax(0,1fr))]">
        <div />
        {frets.map((fret) => (
          <div key={fret} className="flex justify-center">
            {DOT_FRETS.includes(fret) ? <span className="h-1.5 w-1.5 rounded-full bg-amber-100/38" /> : null}
          </div>
        ))}
      </div>
      {ALL_DROP_STRING_INDEXES.map((stringIndex) => {
        const isSelected = selectedStrings.includes(stringIndex);
        const accent = getStringAccent(stringIndex);
        return (
          <div
            key={stringIndex}
            className={`relative grid min-h-8 grid-cols-[4rem_repeat(12,minmax(0,1fr))] items-center overflow-hidden transition-opacity sm:min-h-9 ${showNotes && !isSelected ? "opacity-60" : ""
              }`}
            aria-label={`Quick peek ${getStringFocusLabel(stringIndex)} row`}
            data-testid={`quick-peek-row-${stringIndex}`}
          >
            {isSelected ? (
              <div
                className="pointer-events-none absolute left-16 right-0 top-1/2 z-0 h-3 -translate-y-1/2 rounded-full"
                style={{
                  background: `linear-gradient(90deg, transparent, ${getAccentRgba(accent.color, 0.045)} 18%, ${getAccentRgba(accent.color, 0.08)} 50%, ${getAccentRgba(accent.color, 0.045)} 82%, transparent)`,
                  boxShadow: `0 0 10px ${getAccentRgba(accent.color, 0.16)}`,
                }}
              />
            ) : null}
            <div className={`relative z-10 whitespace-nowrap pr-2 text-right text-xs font-semibold ${isSelected ? "text-cyan-50" : "text-amber-100/42"}`}>
              {getStringFocusLabel(stringIndex)}:
            </div>
            {frets.map((fret) => {
              const note = getNoteAtFret(stringIndex, fret);
              const isPlayableNote = playableNotes.includes(note);
              return (
                <div
                  key={fret}
                  className={`relative z-10 flex h-full min-h-8 items-center justify-center border-l border-amber-100/14 font-mono text-[10px] font-black sm:text-xs ${fret === 0 ? "border-r-4 border-r-amber-100/60 bg-slate-950/24" : ""
                    } ${isSelected ? "text-amber-50" : "text-transparent"}`}
                  aria-label={showNotes && isSelected && !isPlayableNote ? `${getStringFocusLabel(stringIndex)} fret ${fret} inactive note` : undefined}
                >
                  <span
                    className="absolute left-0 right-0 top-1/2 block -translate-y-1/2 rounded-full"
                    style={{
                      backgroundColor: isSelected ? accent.color : "#fef3c7",
                      boxShadow: isSelected ? `0 0 7px ${getAccentRgba(accent.color, 0.32)}` : undefined,
                      height: stringIndex < 2 ? "2px" : stringIndex < 4 ? "3px" : "4px",
                      opacity: isSelected ? 0.86 : 0.42,
                    }}
                  />
                  {showNotes && isSelected && isPlayableNote ? (
                    <span className="relative z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-amber-100/70 bg-amber-100/88 px-1 text-[10px] font-black leading-none text-[#3b2415] shadow-[0_0_10px_rgba(254,243,199,0.28)] sm:h-5 sm:min-w-6">
                      {note}
                    </span>
                  ) : null}
                  {showNotes && isSelected && !isPlayableNote ? <span className="relative z-10 h-1 w-1 rounded-full bg-amber-100/16" aria-hidden="true" /> : null}
                </div>
              );
            })}
          </div>
        );
      })}
      <PreviewFretNumberRow frets={frets} />
    </div>
  );
}

function PreviewFretNumberRow({ frets }: { frets: number[] }) {
  return (
    <div className="grid grid-cols-[4rem_repeat(12,minmax(0,1fr))] text-center font-mono text-[9px] font-bold text-amber-100/58">
      <div />
      {frets.map((fret) => (
        <div key={fret} className={fret === 0 ? "text-[8px] uppercase text-cyan-100/72" : ""}>
          {fret === 0 ? "Open" : fret}
        </div>
      ))}
    </div>
  );
}

function DropGameHud({
  score,
  combo,
  lives,
  timeLeftMs,
  runFormat,
  bestScore,
  stringSelection,
  practiceContext,
  targetDurationMs,
  runMode,
  speedMode,
  focusPoolSize,
  onHome,
}: {
  score: number;
  combo: number;
  lives: number;
  timeLeftMs: number;
  runFormat: DropRunFormat;
  bestScore: number;
  stringSelection: DropStringSelection;
  practiceContext: DropPracticeContext;
  targetDurationMs: number | null;
  runMode: "normal" | "focus";
  speedMode: DropSpeedMode;
  focusPoolSize: number;
  onHome: () => void;
}) {
  const seconds = Math.ceil(timeLeftMs / 1000);
  const speedConfig = getDropSpeedModeConfig(speedMode);
  const isPhoneLandscape = usePhoneLandscape();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const focusSummary = runMode === "focus"
    ? `Focus Practice · ${focusPoolSize} cells`
    : `Focus: ${getPracticeLabel(stringSelection, practiceContext)}`;

  if (isPhoneLandscape) {
    return (
      <div className="drop-game-hud flex flex-col gap-1">
        <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/86 p-2 shadow-lg">
          <button
            type="button"
            onClick={onHome}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/30 hover:text-white"
            aria-label="End run"
            title="End run"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <HudStat label="Score" value={score} strong className="flex min-w-0 flex-1" />
          {runFormat === "survival" ? (
            <Lives value={lives} />
          ) : (
            <div className="flex h-11 min-w-20 items-center justify-center gap-2 rounded-lg border border-cyan-200/25 bg-cyan-300/12 px-3 fd-display fd-numeric text-2xl font-bold text-cyan-50" aria-label={`${seconds} seconds remaining`}>
              <Timer className="h-5 w-5 text-cyan-200" />
              {seconds}
            </div>
          )}
          <button
            type="button"
            onClick={() => setDetailsOpen((isOpen) => !isOpen)}
            aria-expanded={detailsOpen}
            aria-label={detailsOpen ? "Hide run details" : "Show run details"}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition ${detailsOpen
                ? "border-amber-100/70 bg-amber-300/16 text-amber-100"
                : "border-slate-700 text-slate-200 hover:border-cyan-200/70 hover:text-cyan-100"
              }`}
          >
            <Info className="h-5 w-5" />
          </button>
        </div>
        {detailsOpen ? (
          <div className="drop-game-hud-details flex flex-wrap items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/92 p-2 shadow-lg">
            <HudStat label="Combo" value={combo} />
            <HudStat label="Best" value={bestScore} icon={<Trophy className="h-4 w-4 text-amber-200" />} />
            <div className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-3 text-sm font-medium text-slate-400">
              <span>{focusSummary} · {runFormat === "survival" ? "Adaptive pace" : speedConfig.label}</span>
              {runFormat === "timed-trial" && SHOW_DEBUG_HUD && targetDurationMs ? (
                <span className="ml-3 border-l border-slate-700/80 pl-3 text-[10px] text-slate-500">Dev pacing: {targetDurationMs}ms</span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="drop-game-hud grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/86 p-2 shadow-lg sm:grid-cols-[auto_repeat(3,minmax(5.5rem,auto))_1fr_auto]">
      <button
        type="button"
        onClick={onHome}
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/30 hover:text-white"
        aria-label="End run"
        title="End run"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
      <HudStat label="Score" value={score} strong />
      <HudStat label="Combo" value={combo} />
      <HudStat label="Best" value={bestScore} icon={<Trophy className="h-4 w-4 text-amber-200" />} className="hidden sm:flex" />
      <div className="hidden items-center justify-center rounded-lg px-3 text-sm font-medium text-slate-400 xl:flex">
        <span>{focusSummary} · {runFormat === "survival" ? "Adaptive pace" : speedConfig.label}</span>
        {runFormat === "timed-trial" && SHOW_DEBUG_HUD && targetDurationMs ? (
          <span className="ml-3 border-l border-slate-700/80 pl-3 text-[10px] text-slate-500">Dev pacing: {targetDurationMs}ms</span>
        ) : null}
      </div>
      <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
        {runFormat === "survival" ? (
          <Lives value={lives} />
        ) : (
          <div className="flex h-11 min-w-24 items-center justify-center gap-2 rounded-lg border border-cyan-200/25 bg-cyan-300/12 px-3 fd-display fd-numeric text-2xl font-bold text-cyan-50" aria-label={`${seconds} seconds remaining`}>
            <Timer className="h-5 w-5 text-cyan-200" />
            {seconds}
          </div>
        )}
      </div>
    </div>
  );
}

function Lives({ value }: { value: number }) {
  return (
    <div className="flex h-11 items-center gap-1.5 rounded-lg border border-red-300/25 bg-red-400/12 px-3" aria-label={`${value} lives`}>
      {Array.from({ length: 3 }, (_, index) => (
        <LifePick
          key={index}
          active={index < value}
        />
      ))}
    </div>
  );
}

function LifePick({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`h-5 w-5 ${active ? "drop-shadow-[0_0_8px_rgba(248,113,113,0.45)]" : ""}`}
    >
      <path
        d="M12 2.8 C16.4 2.8 20 5.6 20.9 9.7 C21.8 14.1 18.7 18.3 13.5 21.6 C12.6 22.2 11.4 22.2 10.5 21.6 C5.3 18.3 2.2 14.1 3.1 9.7 C4 5.6 7.6 2.8 12 2.8 Z"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        className={active ? "text-red-300" : "text-slate-600"}
      />
      <path
        d="M7.5 9.2 C8.6 6.9 11.2 5.8 14.1 6.3 C11.2 7 9 8.8 7.4 12 C7 11.1 7 10 7.5 9.2 Z"
        fill="currentColor"
        className={active ? "text-red-50/65" : "text-slate-600/35"}
      />
    </svg>
  );
}

function getAccentRgba(hexColor: string, alpha: number): string {
  const hex = hexColor.replace("#", "");
  const value = Number.parseInt(hex, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red},${green},${blue},${alpha})`;
}

function HudStat({
  label,
  value,
  icon,
  strong = false,
  className = "flex",
}: {
  label: string;
  value: number;
  icon?: ReactNode;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={`${className} h-11 min-w-20 items-center justify-between gap-3 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3`}>
      <span className="text-xs font-medium text-slate-400">{label}</span>
      <span className={`flex items-center gap-1 fd-display fd-numeric font-bold text-white ${strong ? "text-2xl" : "text-xl"}`}>
        {icon}
        {value}
      </span>
    </div>
  );
}

function StringPracticeSelector({
  value,
  onChange,
}: {
  value: DropStringSelection;
  onChange: (stringSelection: DropStringSelection) => void;
}) {
  const selected = normalizeStringSelection(value);
  const allSelected = selected.length === ALL_DROP_STRING_INDEXES.length;

  function toggleString(stringIndex: DropStringIndex) {
    if (selected.includes(stringIndex)) {
      if (selected.length === 1) return;
      onChange(selected.filter((selectedString) => selectedString !== stringIndex));
      return;
    }

    onChange(ALL_DROP_STRING_INDEXES.filter((selectedString) => selectedString === stringIndex || selected.includes(selectedString)));
  }

  return (
    <div className="drop-string-selector mx-auto mt-5 max-w-2xl">
      <p className="drop-string-selector-heading fd-field-label">Practice strings</p>
      <div className="drop-string-grid mt-2 flex flex-wrap justify-center gap-1.5">
        {DROP_STRING_FOCUS_OPTIONS.map((option) => {
          const isSelected = selected.includes(option.value);
          return (
            <button
              key={option.label}
              type="button"
              onClick={() => toggleString(option.value)}
              aria-pressed={isSelected}
              className={`drop-string-button min-h-8 min-w-14 rounded-md border px-2.5 text-xs font-semibold transition ${isSelected
                  ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
                  : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
            >
              {option.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChange(ALL_DROP_STRING_INDEXES)}
          aria-pressed={allSelected}
          className={`drop-string-button min-h-8 min-w-14 rounded-md border px-2.5 text-xs font-semibold transition ${allSelected
              ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
              : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
        >
          All
        </button>
      </div>
    </div>
  );
}

function NoteFocusSelector({
  value,
  onChange,
}: {
  value: DropPracticeContext;
  onChange: (practiceContext: DropPracticeContext) => void;
}) {
  const normalized = normalizePracticeContext(value);
  const selectedNotes = getSelectedPracticeNotes(normalized);
  const allNotesSelected = selectedNotes.length === CURRENT_DROP_NOTE_POOL.notes.length;

  function commitNotes(nextNotes: readonly Note[]) {
    const normalizedNotes = normalizePracticeNotes(nextNotes);
    onChange(
      normalizedNotes.length === CURRENT_DROP_NOTE_POOL.notes.length
        ? DEFAULT_DROP_PRACTICE_CONTEXT
        : { practiceType: "note-focus", selectedNotes: normalizedNotes },
    );
  }

  function toggleNote(note: Note) {
    if (selectedNotes.includes(note)) {
      if (selectedNotes.length === 1) return;
      commitNotes(selectedNotes.filter((selectedNote) => selectedNote !== note));
      return;
    }

    commitNotes([...selectedNotes, note]);
  }

  return (
    <div className="drop-note-focus mx-auto mt-5 max-w-2xl text-sm">
      <p className="drop-note-focus-heading fd-field-label">Practice notes</p>
      <div className="drop-note-focus-grid mt-2 flex flex-wrap items-center justify-center gap-1.5">
        {CURRENT_DROP_NOTE_POOL.notes.map((note) => {
          const isSelected = selectedNotes.includes(note);
          return (
            <button
              key={note}
              type="button"
              onClick={() => toggleNote(note)}
              aria-pressed={isSelected}
              aria-label={`Practice note ${note}`}
              className={`drop-note-button min-h-9 min-w-10 rounded-md border px-3 text-sm font-semibold transition ${isSelected
                  ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
                  : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
            >
              {note}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => commitNotes(CURRENT_DROP_NOTE_POOL.notes)}
          aria-pressed={allNotesSelected}
          aria-label="All practice notes"
          className={`drop-note-button min-h-9 min-w-12 rounded-md border px-3 text-sm font-semibold transition ${allNotesSelected
              ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
              : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
        >
          All
        </button>
      </div>
    </div>
  );
}

function SpeedModeSelector({
  value,
  onChange,
}: {
  value: DropSpeedMode;
  onChange: (speedMode: DropSpeedMode) => void;
}) {
  return (
    <div className="drop-speed-selector mx-auto mt-5 max-w-2xl">
      <p className="drop-speed-heading fd-field-label">Pick speed</p>
      <div className="drop-speed-grid mt-2 grid gap-2 sm:grid-cols-3">
        {DROP_SPEED_MODE_CONFIGS.map((config) => {
          const isSelected = value === config.id;
          return (
            <button
              key={config.id}
              type="button"
              onClick={() => onChange(config.id)}
              aria-pressed={isSelected}
              className={`drop-speed-button min-h-20 rounded-lg border px-3 py-2 text-left transition ${isSelected
                  ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
                  : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
            >
              <span className="block text-sm font-semibold">{config.label}</span>
              <span className={`mt-1 block text-xs font-semibold leading-snug ${isSelected ? "text-amber-100/75" : "text-slate-400"}`}>
                {config.description}
              </span>
              <span className={`fd-numeric mt-1.5 block text-xs font-medium ${isSelected ? "text-amber-200/70" : "text-slate-500"}`}>
                about {(config.targetDurationMs / 1000).toFixed(config.targetDurationMs % 1000 === 0 ? 0 : 1)}s
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RunFormatSelector({
  value,
  onChange,
}: {
  value: DropRunFormat;
  onChange: (runFormat: DropRunFormat) => void;
}) {
  const options: readonly { id: DropRunFormat; label: string; description: string }[] = [
    { id: "timed-trial", label: "Timed Trial", description: "Find as many notes as you can in 60 seconds." },
    { id: "survival", label: "Survival", description: "Three lives. The pace adapts to your recall." },
  ];

  return (
    <div className="drop-run-format-selector mx-auto mt-5 max-w-2xl">
      <p className="fd-field-label">Run type</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const isSelected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              aria-pressed={isSelected}
              className={`min-h-20 rounded-lg border px-3 py-2 text-left transition ${
                isSelected
                  ? "border-amber-200/70 bg-amber-300/[0.12] text-amber-50"
                  : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
              }`}
            >
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className={`mt-1 block text-xs font-semibold leading-snug ${isSelected ? "text-amber-100/75" : "text-slate-400"}`}>{option.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function NotePrompt({
  note,
  progress,
  stringIndex,
  promptSizePx,
  isActive,
  isFinalSecond,
  stageXPercent,
  stageYPercent,
}: {
  note: Note;
  progress: number;
  stringIndex: DropStringIndex;
  promptSizePx: number;
  isActive: boolean;
  isFinalSecond: boolean;
  stageXPercent: number;
  stageYPercent: number;
}) {
  const accent = getStringAccent(stringIndex);
  const svgId = useId().replace(/:/g, "");
  const bodyGradientId = `${svgId}-pickGemBody`;
  const glowGradientId = `${svgId}-pickGemGlow`;
  const edgeGradientId = `${svgId}-pickGemEdge`;
  const upcomingBodyGradientId = `${svgId}-pickGemBodyUpcoming`;
  const upcomingGlowGradientId = `${svgId}-pickGemGlowUpcoming`;
  const scale = isActive ? 1 : 0.9;
  const gemSizePx = Math.round(promptSizePx * scale);
  const timeRemaining = getPromptTimeRemaining(progress);
  const zIndex = isActive ? 30 : 12 + Math.round(progress * 8);
  const barWidthPx = Math.round(gemSizePx * 1.08);

  return (
    <div
      className={`drop-note-prompt pointer-events-none absolute flex flex-col items-center ${isFinalSecond ? "animate-pulse" : ""}`}
      style={{
        left: `${stageXPercent}%`,
        top: `${stageYPercent}%`,
        transform: "translate3d(-50%, -50%, 0)",
        zIndex,
        opacity: isActive ? 1 : 0.62,
        width: barWidthPx,
      }}
      aria-label={`Note prompt ${note}${isActive ? " (active)" : " (upcoming)"}`}
      data-drop-target
      data-drop-target-active={isActive ? "true" : "false"}
      data-final-second={isFinalSecond ? "true" : "false"}
    >
      <div
        className={`relative flex items-center justify-center ${isActive
            ? "drop-shadow-[0_0_28px_rgba(252,211,77,0.55)]"
            : "drop-shadow-[0_0_14px_rgba(103,232,249,0.14)]"
          }`}
        style={{
          filter: isActive
            ? `drop-shadow(0 0 24px rgba(252,211,77,0.55)) drop-shadow(0 0 10px ${accent.glowColor})`
            : `drop-shadow(0 0 12px rgba(103,232,249,0.12))`,
          height: gemSizePx,
          width: gemSizePx,
        }}
      >
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 96 96" aria-hidden="true">
          <defs>
            <linearGradient id={bodyGradientId} x1="20" y1="10" x2="77" y2="88" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#fff7d6" />
              <stop offset="0.32" stopColor="#facc15" />
              <stop offset="0.68" stopColor="#d97706" />
              <stop offset="1" stopColor="#7c2d12" />
            </linearGradient>
            <radialGradient id={glowGradientId} cx="34" cy="22" r="54" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.82" />
              <stop offset="0.24" stopColor="#fde68a" stopOpacity="0.5" />
              <stop offset="0.72" stopColor="#f59e0b" stopOpacity="0.12" />
              <stop offset="1" stopColor="#78350f" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={edgeGradientId} x1="25" y1="8" x2="70" y2="88" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#fffbeb" />
              <stop offset="0.5" stopColor="#fef3c7" stopOpacity="0.62" />
              <stop offset="1" stopColor="#92400e" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient id={upcomingBodyGradientId} x1="20" y1="10" x2="77" y2="88" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#e0f2fe" />
              <stop offset="0.34" stopColor="#7dd3fc" />
              <stop offset="0.72" stopColor="#0369a1" />
              <stop offset="1" stopColor="#0c4a6e" />
            </linearGradient>
            <radialGradient id={upcomingGlowGradientId} cx="34" cy="22" r="54" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="0.28" stopColor="#bae6fd" stopOpacity="0.34" />
              <stop offset="1" stopColor="#0c4a6e" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path
            d="M48 7 C64 7 79 17 85 32 C92 51 80 70 55 88 C51 91 45 91 41 88 C16 70 4 51 11 32 C17 17 32 7 48 7 Z"
            fill={`url(#${isActive ? bodyGradientId : upcomingBodyGradientId})`}
          />
          <path
            d="M48 7 C64 7 79 17 85 32 C92 51 80 70 55 88 C51 91 45 91 41 88 C16 70 4 51 11 32 C17 17 32 7 48 7 Z"
            fill={`url(#${isActive ? glowGradientId : upcomingGlowGradientId})`}
          />
          <path
            d="M48 10 C62 10 75 19 80 33 C86 49 75 66 53 83 C50 85 46 85 43 83 C21 66 10 49 16 33 C21 19 34 10 48 10 Z"
            fill="none"
            stroke={isActive ? `url(#${edgeGradientId})` : accent.color}
            strokeOpacity={isActive ? 1 : 0.55}
            strokeWidth="3"
          />
        </svg>
        <span
          className={`relative z-10 font-black leading-none ${isActive ? "text-slate-950 drop-shadow-[0_2px_0_rgba(255,255,255,0.42)]" : "text-slate-100"
            }`}
          style={{
            fontSize: Math.round(gemSizePx * 0.52),
            WebkitTextStroke: isActive ? "1px rgba(255,251,235,0.32)" : "1px rgba(224,242,254,0.28)",
          }}
        >
          {note}
        </span>
      </div>
      <div
        className={`mt-2 h-1.5 overflow-hidden rounded-full border ${isActive ? "border-amber-100/35 bg-slate-900/70" : "border-cyan-100/20 bg-slate-900/55"
          }`}
        style={{ width: barWidthPx }}
        aria-hidden="true"
      >
        <div
          className={`h-full rounded-full ${isActive ? "bg-amber-200" : "bg-cyan-200/75"}`}
          style={{
            width: `${Math.round(timeRemaining * 100)}%`,
            boxShadow: isActive ? "0 0 10px rgba(251,191,36,0.35)" : undefined,
          }}
        />
      </div>
    </div>
  );
}

function DropGameFretboard({
  visibleTargets,
  stringSelection,
  feedback,
  missReveal,
  onFretClick,
}: {
  visibleTargets: readonly DropVisibleTargetContext[];
  stringSelection: DropStringSelection;
  feedback: DropFeedback | null;
  missReveal: DropMissReveal | null;
  onFretClick: (stringIndex: number, fret: number) => void;
}) {
  const frets = Array.from({ length: DROP_MAX_FRET - DROP_MIN_FRET + 1 }, (_, index) => index + DROP_MIN_FRET);
  const strings = Array.from({ length: 6 }, (_, index) => index);
  const selectedStrings = normalizeStringSelection(stringSelection);

  return (
    <div className={`drop-fretboard ${DROP_FRETBOARD_GRID_COLS} gap-y-[0.15rem] overflow-hidden rounded-lg border border-cyan-200/20 bg-[#2d1d12] p-2 shadow-[0_-18px_52px_rgba(0,0,0,0.35)_inset,0_0_34px_rgba(14,165,233,0.08)]`}>
      <FretNumberRow frets={frets} />
      <PositionDotRow frets={frets} />
      {strings.map((stringIndex) => {
          const typedStringIndex = stringIndex as DropStringIndex;
          const visualState = getStringVisualState(typedStringIndex, selectedStrings, visibleTargets);
          const isActiveTargetString = visualState === "active-target";
          const isSelectedInactiveString = visualState === "selected-inactive";
          const accent = getStringAccent(typedStringIndex);
          const activeRailSoft = getAccentRgba(accent.color, 0.06);
          const activeRailCore = getAccentRgba(accent.color, 0.14);
          const activeRailGlow = getAccentRgba(accent.color, 0.22);
          const activeStringGlow = getAccentRgba(accent.color, 0.4);
          const selectedLineColor = getAccentRgba(accent.color, 0.68);
          const unselectedLineColor = "rgba(254,243,199,0.25)";
          return (
            <div key={stringIndex} className={`drop-fretboard-string-row ${DROP_FRETBOARD_ROW_GRID} relative min-h-8 items-center overflow-visible sm:min-h-9`}>
              {isActiveTargetString ? (
                <div
                  className="drop-fretboard-active-rail pointer-events-none absolute top-1/2 right-0 z-0 h-5 -translate-y-1/2 rounded-full border-y border-white/8"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${activeRailSoft} 18%, ${activeRailCore} 50%, ${activeRailSoft} 82%, transparent)`,
                    boxShadow: `0 0 10px ${activeRailGlow}, inset 0 0 8px ${accent.softColor}`,
                  }}
                />
              ) : null}
              <div
                className={`relative z-10 pr-2 text-right text-xs font-semibold tabular-nums ${isActiveTargetString ? "text-white" : isSelectedInactiveString ? "text-cyan-100/70" : "text-amber-100/34"
                  }`}
              >
                {stringIndex + 1}
              </div>
              {frets.map((fret) => {
                const activeFeedback = feedback?.stringIndex === stringIndex && feedback.fret === fret ? feedback : null;
                const activeMissReveal = missReveal?.stringIndex === typedStringIndex && missReveal.fret === fret ? missReveal : null;
                const isOpen = fret === 0;
                return (
                  <button
                    key={fret}
                    type="button"
                    onClick={() => onFretClick(stringIndex, fret)}
                    className={`drop-fretboard-cell relative z-10 h-full min-h-8 outline-none transition hover:bg-amber-200/12 focus-visible:bg-cyan-300/15 focus-visible:ring-2 focus-visible:ring-cyan-200 sm:min-h-9 ${isOpen
                        ? "border-r-4 border-r-amber-100/85 bg-slate-950/26"
                        : "border-l border-amber-100/18"
                      }`}
                    style={{
                      backgroundColor: isActiveTargetString ? "rgba(255,255,255,0.018)" : undefined,
                    }}
                    aria-label={`String ${stringIndex + 1}, ${fret === 0 ? "open string" : `fret ${fret}`}`}
                  >
                    <span
                      className="absolute left-0 right-0 top-1/2 block -translate-y-1/2 rounded-full"
                      style={{
                        backgroundColor: isActiveTargetString ? accent.color : isSelectedInactiveString ? selectedLineColor : unselectedLineColor,
                        boxShadow: isActiveTargetString
                          ? `0 0 9px ${activeStringGlow}, 0 0 2px ${accent.color}`
                          : isSelectedInactiveString
                            ? `0 0 3px ${getAccentRgba(accent.color, 0.16)}`
                            : undefined,
                        height: isActiveTargetString ? "4px" : isSelectedInactiveString ? "2px" : stringIndex < 2 ? "1px" : "2px",
                        opacity: isActiveTargetString ? 0.92 : isSelectedInactiveString ? 0.76 : 0.38,
                      }}
                    />
                    {isOpen ? (
                      <span className="absolute inset-y-1 right-0 w-1 rounded-full bg-amber-100 shadow-[0_0_10px_rgba(254,243,199,0.45)]" />
                    ) : null}
                    {activeMissReveal ? <MissReveal reveal={activeMissReveal} /> : null}
                    {activeFeedback ? <FretFeedback feedback={activeFeedback} /> : null}
                  </button>
                );
              })}
            </div>
          );
        })}
      <PositionDotRow frets={frets} />
      <FretNumberRow frets={frets} />
    </div>
  );
}

function MissReveal({ reveal }: { reveal: DropMissReveal }) {
  return (
    <span
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-md border border-amber-100/90 bg-amber-200/24 shadow-[0_0_20px_rgba(251,191,36,0.36),inset_0_0_16px_rgba(253,230,138,0.24)]"
      aria-label={`Miss reveal ${reveal.note} on string ${reveal.stringIndex + 1}, ${reveal.fret === 0 ? "open string" : `fret ${reveal.fret}`}`}
      data-testid="miss-reveal"
    >
      <span className="relative z-10 flex h-7 min-w-7 items-center justify-center rounded-full border border-amber-50 bg-amber-200 px-1 font-mono text-sm font-semibold leading-none text-[#3b2415] shadow-[0_0_16px_rgba(254,243,199,0.58)]">
        {reveal.note}
      </span>
    </span>
  );
}

function FretFeedback({ feedback }: { feedback: DropFeedback }) {
  const Icon = feedback.kind === "correct" ? Check : X;
  const isCorrect = feedback.kind === "correct";
  return (
    <span
      className={`pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 shadow-lg ${isCorrect
          ? "border-amber-50 bg-amber-300 text-slate-950 shadow-amber-300/55"
          : "border-red-100/80 bg-red-400/85 text-red-50 shadow-red-400/24"
        }`}
    >
      {isCorrect ? (
        <span className="absolute inset-[-7px] rounded-full border border-amber-100/60 bg-amber-200/10 animate-ping" />
      ) : null}
      <Icon className={`${isCorrect ? "h-5 w-5" : "h-4 w-4"}`} />
    </span>
  );
}

function FretNumberRow({ frets }: { frets: number[] }) {
  return (
    <div className={`drop-fretboard-header-row ${DROP_FRETBOARD_ROW_GRID} text-center font-mono text-[9px] font-bold text-amber-100/62`}>
      <div />
      {frets.map((fret) => (
        <div key={fret} className={fret === 0 ? "text-[8px] uppercase text-cyan-100/80" : ""}>
          {fret === 0 ? "Open" : fret}
        </div>
      ))}
    </div>
  );
}

function PositionDotRow({ frets }: { frets: number[] }) {
  return (
    <div className={`drop-fretboard-header-row ${DROP_FRETBOARD_ROW_GRID} h-4 items-center`}>
      <div />
      {frets.map((fret) => {
        const isDouble = DOUBLE_DOT_FRETS.includes(fret);
        const isSingle = DOT_FRETS.includes(fret) && !isDouble;
        return (
          <div key={fret} className="flex justify-center">
            {isSingle ? <span className="h-2 w-2 rounded-full bg-amber-100/65 shadow-[0_0_8px_rgba(254,243,199,0.28)]" /> : null}
            {isDouble ? (
              <span className="flex gap-0.5 sm:gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-100/70 shadow-[0_0_8px_rgba(254,243,199,0.3)]" />
                <span className="h-2 w-2 rounded-full bg-amber-100/70 shadow-[0_0_8px_rgba(254,243,199,0.3)]" />
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function DropGameResults({
  result,
  bestScore,
  bestFluencyScore,
  stringSelection,
  practiceContext,
  onHome,
  onBackToStats,
  onTryAgain,
  onDrillWeakSpots,
}: {
  result: DropGameResult;
  bestScore: number;
  bestFluencyScore: number;
  stringSelection: DropStringSelection;
  practiceContext: DropPracticeContext;
  onHome: () => void;
  onBackToStats: () => void;
  onTryAgain: () => void;
  onDrillWeakSpots: (pool: readonly DropFocusPoolCell[]) => void;
}) {
  const displayBest = Math.max(bestScore, result.score);
  const displayBestFluency = Math.max(bestFluencyScore, result.fluencyScore);
  const fluencyScoreLabel = getFluencyScoreLabel(result.fluencyScore);
  const selectionLabel = getPracticeLabel(stringSelection, practiceContext);
  const speedConfig = getDropSpeedModeConfig(result.speedMode);
  const motivationMessage = getResultsMotivationMessage({
    fluencyScore: result.fluencyScore,
    rawScore: result.score,
    rawBestScore: bestScore,
    accuracy: result.accuracy,
    misses: result.misses,
    wrong: result.wrong,
    isNewFluencyBest: result.isNewFluencyBest,
    isNewRawBest: result.isNewPersonalBest,
    practiceLabel: selectionLabel,
    averageHitProgress: result.averageHitProgress,
  });
  const isFocusRun = result.runMode === "focus";

  if (result.runFormat === "survival") {
    return (
      <div className="drop-results-screen flex flex-1 items-center justify-center py-8">
        <div className="drop-results-panel w-full max-w-2xl text-center">
          <h1 className="drop-results-eyebrow text-2xl font-bold text-rose-200">Game Over</h1>
          <p className="drop-results-score fd-display fd-numeric mt-3 text-7xl font-extrabold text-white sm:text-8xl" aria-label={`Score ${result.score}`}>
            {result.score}
          </p>
          {result.isNewPersonalBest ? (
            <p className="drop-results-best mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-amber-200/40 bg-amber-300/10 px-3.5 py-1.5 text-sm font-semibold text-amber-100">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              New best: {result.score}
            </p>
          ) : (
            <p className="drop-results-best mt-4 text-base font-medium text-slate-400">Best: {displayBest}</p>
          )}
          <div className="drop-results-stats mx-auto mt-8 flex max-w-sm justify-center divide-x divide-white/[0.08] rounded-xl border border-white/[0.08] text-left">
            <ResultStat label="Best streak" value={result.bestStreak} />
            {result.fastestSurvivalResponseMs !== null ? (
              <ResultStat label="Fastest Answer" value={`${(result.fastestSurvivalResponseMs / 1_000).toFixed(2)}s`} tone="gold" />
            ) : null}
          </div>
          <WeakSpotsPanel stringSelection={stringSelection} practiceContext={practiceContext} onDrill={onDrillWeakSpots} />
          <div className="drop-results-actions mt-10 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onTryAgain()}
              className="drop-results-primary inline-flex min-h-16 items-center justify-center gap-2 rounded-lg bg-amber-300 px-9 text-lg font-bold text-slate-950 shadow-[0_8px_20px_-8px_rgba(251,191,36,0.55)] transition hover:bg-amber-200"
            >
              <RotateCcw className="h-5 w-5" />
              Play Again
            </button>
            <button
              type="button"
              onClick={isFocusRun ? onBackToStats : onHome}
              className="drop-results-secondary inline-flex min-h-14 items-center justify-center gap-2 rounded-lg border border-white/12 px-6 text-base font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/[0.04] hover:text-white"
            >
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              {isFocusRun ? "Back to Stats" : "Change setup"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="drop-results-screen flex flex-1 items-center justify-center py-8">
      <div className="drop-results-panel w-full max-w-2xl text-center">
        <h1 className="drop-results-eyebrow sr-only">run complete</h1>
        <p className="drop-results-score-label text-sm font-medium text-slate-400">Fluency score</p>
        <p className="drop-results-score fd-display fd-numeric mt-1 text-7xl font-extrabold text-white sm:text-8xl">
          {result.fluencyScore}
          <span className="ml-1 align-baseline text-2xl font-bold text-slate-500 sm:text-3xl">/1000</span>
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm">
          <span className="font-semibold text-cyan-200">{fluencyScoreLabel}</span>
          <span className="h-1 w-1 rounded-full bg-slate-600" aria-hidden="true" />
          {result.isNewFluencyBest ? (
            <span className="drop-results-best inline-flex items-center gap-1.5 rounded-full border border-amber-200/40 bg-amber-300/10 px-3 py-1 font-semibold text-amber-100">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              New best fluency
            </span>
          ) : (
            <span className="drop-results-best font-medium text-slate-400">Best Fluency {displayBestFluency}</span>
          )}
        </div>
        {isFocusRun ? (
          <p className="mx-auto mt-4 max-w-md text-sm font-medium text-amber-100/85">
            Focus Practice · {result.focusPoolSize} weak cell{result.focusPoolSize === 1 ? "" : "s"} drilled
          </p>
        ) : null}
        <p className="drop-results-suggestion mx-auto mt-5 max-w-md text-base font-medium text-slate-200">{motivationMessage}</p>
        <ResultsTrendStrip trend={result.trend} />
        <div className="drop-results-stats mx-auto mt-8 grid max-w-xl grid-cols-3 divide-white/[0.08] rounded-xl border border-white/[0.08] text-left sm:grid-cols-5 sm:divide-x">
          <ResultStat label="Notes found" value={result.score} tone="gold" />
          <ResultStat label="Accuracy" value={`${result.accuracy}%`} tone="muted" />
          <ResultStat label="Wrong Taps" value={result.wrong} tone="muted" />
          <ResultStat label="Misses" value={result.misses} tone="muted" />
          <ResultStat label="Best streak" value={result.bestStreak} />
        </div>
        <p className="mt-4 text-xs font-medium text-slate-500">Timed Trial · {selectionLabel} · {speedConfig.label} · raw best {displayBest}</p>
        {isFocusRun ? null : (
          <WeakSpotsPanel stringSelection={stringSelection} practiceContext={practiceContext} onDrill={onDrillWeakSpots} />
        )}
        <div className="drop-results-actions mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onTryAgain()}
            className="drop-results-primary inline-flex min-h-16 items-center justify-center gap-2 rounded-lg bg-amber-300 px-9 text-lg font-bold text-slate-950 shadow-[0_8px_20px_-8px_rgba(251,191,36,0.55)] transition hover:bg-amber-200"
          >
            <RotateCcw className="h-5 w-5" />
            {isFocusRun ? "Practice Again" : "Play Again"}
          </button>
          <button
            type="button"
            onClick={isFocusRun ? onBackToStats : onHome}
            className="drop-results-secondary inline-flex min-h-14 items-center justify-center gap-2 rounded-lg border border-white/12 px-6 text-base font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/[0.04] hover:text-white"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            {isFocusRun ? "Back to Stats" : "Change setup"}
          </button>
        </div>
      </div>
    </div>
  );
}

function formatCellPosition(stringIndex: number, fret: number): string {
  const stringLabel = getStringFocusLabel(stringIndex as DropStringIndex);
  return `${stringLabel} string, ${fret === 0 ? "open" : `fret ${fret}`}`;
}

/**
 * Closes the learning loop on the results screen: the weakest positions in
 * this run's scope, why they are weak, and a one-tap drill.
 */
function WeakSpotsPanel({
  stringSelection,
  practiceContext,
  onDrill,
}: {
  stringSelection: DropStringSelection;
  practiceContext: DropPracticeContext;
  onDrill: (pool: readonly DropFocusPoolCell[]) => void;
}) {
  const [spots, setSpots] = useState<WeakSpot[] | null>(null);
  const strings = normalizeStringSelection(stringSelection);
  const notes = getSelectedPracticeNotes(practiceContext);
  const scopeKey = `${strings.join(",")}|${notes.join(",")}`;

  useEffect(() => {
    let isCurrent = true;
    void flushCellProgressWrites().then(() => {
      if (isCurrent) setSpots(getWeakSpots(readCellProgressRecordsSync(), { strings, notes }));
    });
    return () => {
      isCurrent = false;
    };
    // scopeKey captures strings + notes; the arrays themselves are rebuilt every render.
  }, [scopeKey]);

  if (!spots || spots.length === 0) return null;

  const pool: DropFocusPoolCell[] = spots.map((spot) => ({
    cellId: spot.cellId,
    note: spot.note as Note,
    stringIndex: spot.stringIndex as DropStringIndex,
    fret: spot.fret,
    fluencyScore: spot.fluencyScore ?? 0,
  }));

  return (
    <section className="drop-weak-spots mx-auto mt-9 w-full max-w-xl text-left" aria-labelledby="weak-spots-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="weak-spots-heading" className="text-base font-semibold text-white">Where you&rsquo;re losing time</h2>
        <p className="text-xs text-slate-500">Your next run will serve these more often</p>
      </div>
      <ul className="mt-3 divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-white/[0.02]">
        {spots.map((spot) => (
          <li key={spot.cellId} className="flex items-center gap-4 px-4 py-3">
            <span className="fd-display grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-300/12 text-base font-bold text-amber-100 ring-1 ring-amber-200/25">
              {spot.note}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-100">{formatCellPosition(spot.stringIndex, spot.fret)}</span>
              <span className="block truncate text-xs text-slate-400">
                {spot.accuracy}% over {spot.attempts} {spot.attempts === 1 ? "try" : "tries"}
                {spot.mostConfusedWith ? ` · often mistaken for ${spot.mostConfusedWith}` : ""}
              </span>
            </span>
            <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
              <span className="block h-full rounded-full bg-rose-300/80" style={{ width: `${Math.round(Math.min(1, spot.need) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => onDrill(pool)}
        className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-amber-200 transition hover:text-amber-100"
      >
        <Zap className="h-4 w-4" aria-hidden="true" />
        Drill {spots.length === 1 ? "this spot" : `these ${spots.length} spots`}
      </button>
    </section>
  );
}

function ResultsTrendStrip({ trend }: { trend: DropRunTrend }) {
  if (trend.kind === "placeholder") {
    return (
      <div className="drop-results-trend mx-auto mt-5 flex max-w-md items-center justify-center rounded-full border border-slate-700/65 bg-slate-950/36 px-4 py-2 text-xs font-bold text-slate-400">
        {trend.message}
      </div>
    );
  }

  const minScore = Math.min(...trend.scores);
  const maxScore = Math.max(...trend.scores);
  const range = Math.max(1, maxScore - minScore);
  const deltaLabel = trend.delta > 0 ? `+${trend.delta}` : trend.delta < 0 ? `-${Math.abs(trend.delta)}` : "±0";

  return (
    <div
      className="drop-results-trend mx-auto mt-5 flex max-w-md items-center justify-between gap-4 rounded-full border border-cyan-200/18 bg-slate-950/42 px-4 py-2 text-xs font-semibold text-slate-300"
      role="img"
      aria-label={trend.accessibleLabel}
      title={trend.accessibleLabel}
    >
      <span className="shrink-0 uppercase tracking-[0.16em] text-cyan-100/70">Last 5 here</span>
      <div className="flex min-w-24 flex-1 items-end justify-center gap-1.5" aria-hidden="true">
        {trend.scores.map((score, index) => {
          const height = 0.35 + ((score - minScore) / range) * 0.65;
          return (
            <span
              key={`${score}-${index}`}
              className="w-2 rounded-full bg-amber-200/80 shadow-[0_0_10px_rgba(251,191,36,0.14)]"
              style={{ height: `${Math.round(height * 26)}px` }}
            />
          );
        })}
      </div>
      <span className="shrink-0 font-mono text-sm text-amber-100">{deltaLabel}</span>
    </div>
  );
}

function ResultStat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number | string;
  tone?: "default" | "gold" | "muted";
}) {
  const valueClass = tone === "gold" ? "text-amber-200" : tone === "muted" ? "text-slate-200" : "text-white";

  return (
    <div className="drop-result-stat min-w-0 px-4 py-3">
      <p className="drop-result-stat-label truncate text-xs font-medium text-slate-400">{label}</p>
      <p className={`drop-result-stat-value fd-display fd-numeric mt-0.5 text-2xl font-bold ${valueClass}`}>{value}</p>
    </div>
  );
}
