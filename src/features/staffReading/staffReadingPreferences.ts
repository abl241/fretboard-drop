import {
  clampRhythmBpm,
  RHYTHM_BPM_DEFAULT,
} from "./config/staffReadingConfig";

const BPM_STORAGE_KEY = "fretboard-drop:staff-reading:bpm:v1";
const METRONOME_STORAGE_KEY =
  "fretboard-drop:staff-reading:metronome-enabled:v1";
const TIMING_FEEDBACK_STORAGE_KEY =
  "fretboard-drop:staff-reading:timing-feedback-enabled:v1";

export interface StaffReadingPreferences {
  bpm: number;
  metronomeEnabled: boolean;
  timingFeedbackEnabled: boolean;
}

const DEFAULT_PREFERENCES: StaffReadingPreferences = {
  bpm: RHYTHM_BPM_DEFAULT,
  metronomeEnabled: false,
  timingFeedbackEnabled: true,
};

function getBrowserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

function readBoolean(storage: Storage, key: string, fallback: boolean): boolean {
  const value = storage.getItem(key);

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  return fallback;
}

export function readStaffReadingPreferences(
  storage?: Storage,
): StaffReadingPreferences {
  const resolvedStorage =
    storage ?? getBrowserStorage();

  if (!resolvedStorage) {
    return DEFAULT_PREFERENCES;
  }

  try {
    const savedBpm = Number(resolvedStorage.getItem(BPM_STORAGE_KEY));

    return {
      bpm:
        Number.isFinite(savedBpm) && savedBpm > 0
          ? clampRhythmBpm(savedBpm)
          : DEFAULT_PREFERENCES.bpm,
      metronomeEnabled: readBoolean(
        resolvedStorage,
        METRONOME_STORAGE_KEY,
        DEFAULT_PREFERENCES.metronomeEnabled,
      ),
      timingFeedbackEnabled: readBoolean(
        resolvedStorage,
        TIMING_FEEDBACK_STORAGE_KEY,
        DEFAULT_PREFERENCES.timingFeedbackEnabled,
      ),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writeStaffReadingPreferences(
  preferences: StaffReadingPreferences,
  storage?: Storage,
): void {
  const resolvedStorage =
    storage ?? getBrowserStorage();

  if (!resolvedStorage) {
    return;
  }

  try {
    resolvedStorage.setItem(
      BPM_STORAGE_KEY,
      String(clampRhythmBpm(preferences.bpm)),
    );
    resolvedStorage.setItem(
      METRONOME_STORAGE_KEY,
      String(preferences.metronomeEnabled),
    );
    resolvedStorage.setItem(
      TIMING_FEEDBACK_STORAGE_KEY,
      String(preferences.timingFeedbackEnabled),
    );
  } catch {
    // Practice remains playable when storage is unavailable or full.
  }
}
