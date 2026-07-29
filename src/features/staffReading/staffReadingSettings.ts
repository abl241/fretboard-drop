import {
  DEFAULT_PLAY_BOUNDARY,
  PLAY_BOUNDARY_LIMITS,
  POSITION_PRESETS,
  SUPPORTED_FRET_RANGE,
} from "./config/staffReadingConfig";
import type {
  FretRange,
  PlayBoundarySettings,
  PositionPresetId,
} from "./types";

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getPositionRange(
  presetId: PositionPresetId,
  customRange: FretRange,
): FretRange {
  if (presetId === "custom") {
    return customRange;
  }

  const preset = POSITION_PRESETS.find(({ id }) => id === presetId);
  if (!preset) {
    return POSITION_PRESETS[0].range;
  }

  return preset.range;
}

export function updateCustomFretRange(
  currentRange: FretRange,
  field: keyof FretRange,
  nextValue: number,
): FretRange {
  const boundedValue = clamp(
    Math.round(Number.isFinite(nextValue) ? nextValue : 0),
    SUPPORTED_FRET_RANGE.start,
    SUPPORTED_FRET_RANGE.end,
  );

  if (field === "start") {
    return {
      start: Math.min(boundedValue, currentRange.end),
      end: currentRange.end,
    };
  }

  return {
    start: currentRange.start,
    end: Math.max(boundedValue, currentRange.start),
  };
}

export function toggleRequiredSelection<T>(
  selected: readonly T[],
  value: T,
): readonly T[] {
  if (!selected.includes(value)) {
    return [...selected, value];
  }

  if (selected.length === 1) {
    return selected;
  }

  return selected.filter((item) => item !== value);
}

export function normalizeBoundaryValue(
  normalizedX: number,
  snapToFret: boolean,
): number {
  const bounded = clamp(
    normalizedX,
    PLAY_BOUNDARY_LIMITS.min,
    PLAY_BOUNDARY_LIMITS.max,
  );
  const snapped = snapToFret
    ? Math.round(bounded * SUPPORTED_FRET_RANGE.end) /
      SUPPORTED_FRET_RANGE.end
    : bounded;

  return clamp(
    snapped,
    PLAY_BOUNDARY_LIMITS.min,
    PLAY_BOUNDARY_LIMITS.max,
  );
}

export function resetPlayBoundary(): PlayBoundarySettings {
  return { ...DEFAULT_PLAY_BOUNDARY };
}

