import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAY_BOUNDARY,
  POSITION_PRESETS,
} from "./config/staffReadingConfig";
import {
  getPositionRange,
  normalizeBoundaryValue,
  resetPlayBoundary,
  toggleRequiredSelection,
  updateCustomFretRange,
} from "./staffReadingSettings";

describe("Staff Reading settings", () => {
  it("keeps all position preset ranges in one configuration", () => {
    expect(
      POSITION_PRESETS.map(({ id, range }) => [id, range.start, range.end]),
    ).toEqual([
      ["first", 0, 4],
      ["second", 2, 6],
      ["third", 3, 7],
      ["fifth", 5, 9],
      ["seventh", 7, 11],
    ]);
    expect(getPositionRange("third", { start: 0, end: 0 })).toEqual({
      start: 3,
      end: 7,
    });
  });

  it("keeps custom fret ranges supported and ordered", () => {
    expect(
      updateCustomFretRange({ start: 3, end: 7 }, "start", 10),
    ).toEqual({ start: 7, end: 7 });
    expect(
      updateCustomFretRange({ start: 3, end: 7 }, "end", 1),
    ).toEqual({ start: 3, end: 3 });
    expect(
      updateCustomFretRange({ start: 3, end: 7 }, "end", 99),
    ).toEqual({ start: 3, end: 12 });
  });

  it("does not remove the final required selection", () => {
    expect(toggleRequiredSelection(["low-e"], "low-e")).toEqual(["low-e"]);
    expect(toggleRequiredSelection(["low-e", "a"], "low-e")).toEqual(["a"]);
    expect(toggleRequiredSelection(["low-e"], "a")).toEqual(["low-e", "a"]);
  });

  it("clamps, snaps, and resets the shared play boundary", () => {
    expect(normalizeBoundaryValue(0.7, true)).toBe(2 / 3);
    expect(normalizeBoundaryValue(-1, false)).toBe(0.25);
    expect(normalizeBoundaryValue(2, false)).toBe(0.85);
    expect(resetPlayBoundary()).toEqual(DEFAULT_PLAY_BOUNDARY);
    expect(resetPlayBoundary()).not.toBe(DEFAULT_PLAY_BOUNDARY);
  });
});

