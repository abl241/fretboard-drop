import { describe, expect, it } from "vitest";
import {
  ADAPTIVE_MAX_WEIGHT,
  ADAPTIVE_UNSEEN_WEIGHT,
  buildCellNeedWeights,
  getCellNeedWeight,
  getWeakSpots,
  pickAdaptiveCandidate,
} from "./adaptiveTargeting";
import {
  createEmptyCellProgress,
  recordCorrectResolution,
  recordMissResolution,
  recordWrongFretTap,
  type CellProgressRecord,
} from "./dropCellProgress";
import type { DropStringIndex } from "./dropGameTypes";

const NOW = new Date("2026-03-10T12:00:00.000Z");

function practicedCell(
  stringIndex: DropStringIndex,
  fret: number,
  outcomes: readonly ("fast" | "slow" | "miss")[],
  practicedAt: Date = NOW,
): CellProgressRecord {
  return outcomes.reduce((record, outcome) => {
    if (outcome === "miss") return recordMissResolution(record, practicedAt);
    return recordCorrectResolution(record, outcome === "fast" ? 0.15 : 0.85, practicedAt);
  }, createEmptyCellProgress({ stringIndex, fret }, practicedAt));
}

function sequence(values: readonly number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length];
}

describe("getCellNeedWeight", () => {
  it("treats never-seen cells as worth learning", () => {
    expect(getCellNeedWeight(null, NOW)).toBe(ADAPTIVE_UNSEEN_WEIGHT);
  });

  it("weights slow, error-prone cells above fast, accurate ones", () => {
    const strong = practicedCell(0, 5, Array(12).fill("fast"));
    const weak = practicedCell(0, 7, ["slow", "miss", "slow", "miss", "slow", "miss"]);

    expect(getCellNeedWeight(weak, NOW)).toBeGreaterThan(getCellNeedWeight(strong, NOW) * 3);
  });

  it("brings mastered cells back into rotation after time away", () => {
    const practicedLastWeek = new Date(NOW.getTime() - 7 * 86_400_000);
    const fresh = practicedCell(1, 3, Array(12).fill("fast"));
    const stale = practicedCell(1, 3, Array(12).fill("fast"), practicedLastWeek);

    expect(getCellNeedWeight(stale, NOW)).toBeGreaterThan(getCellNeedWeight(fresh, NOW));
  });

  it("boosts a cell whose most recent attempt was a miss", () => {
    const base = practicedCell(2, 2, ["fast", "fast", "fast", "fast", "fast"]);
    const justMissed = recordMissResolution(base, NOW);

    expect(getCellNeedWeight(justMissed, NOW)).toBeGreaterThan(getCellNeedWeight(base, NOW));
    expect(getCellNeedWeight(justMissed, NOW)).toBeLessThanOrEqual(ADAPTIVE_MAX_WEIGHT);
  });
});

describe("pickAdaptiveCandidate", () => {
  const candidates = [
    { targetKey: "standard:0:1" },
    { targetKey: "standard:0:3" },
  ] as const;

  it("samples in proportion to need when not exploring", () => {
    const weights = { "standard:0:1": 0.2, "standard:0:3": 1.2 } as const;
    // 0.9 skips exploration; 0.5 * 1.4 = 0.7 lands past the first weight (0.2).
    expect(pickAdaptiveCandidate(candidates, weights, sequence([0.9, 0.5]))).toBe(candidates[1]);
    // 0.1 * 1.4 = 0.14 lands inside the first weight.
    expect(pickAdaptiveCandidate(candidates, weights, sequence([0.9, 0.1]))).toBe(candidates[0]);
  });

  it("explores uniformly a fraction of the time", () => {
    const weights = { "standard:0:1": 0.01, "standard:0:3": 1.4 } as const;
    expect(pickAdaptiveCandidate(candidates, weights, sequence([0.05, 0.1]))).toBe(candidates[0]);
  });

  it("skews a long run toward the weak cell", () => {
    const weak = practicedCell(0, 1, ["miss", "slow", "miss", "slow", "miss", "slow"]);
    const strong = practicedCell(0, 3, Array(12).fill("fast"));
    const weights = buildCellNeedWeights([weak, strong], NOW)!;
    let seed = 42;
    const random = () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    const picks = Array.from({ length: 2_000 }, () => pickAdaptiveCandidate(candidates, weights, random).targetKey);
    const weakShare = picks.filter((key) => key === "standard:0:1").length / picks.length;

    expect(weakShare).toBeGreaterThan(0.7);
  });
});

describe("getWeakSpots", () => {
  it("ranks the weakest practiced cells, scoped to the run, with their most common confusion", () => {
    let confused = practicedCell(1, 5, ["miss", "slow", "miss"]);
    confused = recordWrongFretTap(confused, 6, NOW, 5, "F");
    confused = recordWrongFretTap(confused, 6, NOW, 5, "F");
    confused = recordWrongFretTap(confused, 3, NOW, 5, "D");
    const fine = practicedCell(1, 1, Array(12).fill("fast"));
    const otherString = practicedCell(4, 2, ["miss", "miss", "miss"]);

    const spots = getWeakSpots([confused, fine, otherString], { strings: [1], now: NOW });

    expect(spots).toHaveLength(1);
    expect(spots[0]).toMatchObject({ stringIndex: 1, fret: 5, note: "E", mostConfusedWith: "F" });
  });

  it("ignores cells that were never asked", () => {
    expect(getWeakSpots([createEmptyCellProgress({ stringIndex: 0, fret: 0 }, NOW)], { now: NOW })).toEqual([]);
  });
});
