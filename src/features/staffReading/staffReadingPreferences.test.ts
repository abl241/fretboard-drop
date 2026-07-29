import { describe, expect, it } from "vitest";
import {
  readStaffReadingPreferences,
  writeStaffReadingPreferences,
} from "./staffReadingPreferences";

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  };
}

describe("Staff Reading preferences", () => {
  it("persists tempo, metronome, and timing feedback", () => {
    const storage = createMemoryStorage();
    writeStaffReadingPreferences(
      {
        bpm: 132,
        metronomeEnabled: true,
        timingFeedbackEnabled: false,
      },
      storage,
    );

    expect(readStaffReadingPreferences(storage)).toEqual({
      bpm: 132,
      metronomeEnabled: true,
      timingFeedbackEnabled: false,
    });
  });

  it("uses defaults and clamps out-of-range saved tempo", () => {
    const storage = createMemoryStorage();
    expect(readStaffReadingPreferences(storage)).toEqual({
      bpm: 100,
      metronomeEnabled: false,
      timingFeedbackEnabled: true,
    });

    writeStaffReadingPreferences(
      {
        bpm: 999,
        metronomeEnabled: false,
        timingFeedbackEnabled: true,
      },
      storage,
    );
    expect(readStaffReadingPreferences(storage).bpm).toBe(180);
  });
});
