import type { Note } from "@/lib/fretboard";
import { calculateCellFluency } from "./dropCellFluency";
import type { CellProgressRecord, FretboardCellId } from "./dropCellProgress";

/**
 * Adaptive target selection.
 *
 * Every fretboard position the player has seen carries a per-cell record
 * (accuracy, recall speed, recent outcomes, confusions, last practice date).
 * Before a run starts we turn those records into a "need" weight per cell, and
 * the target generator samples from the eligible positions in proportion to
 * that need. Weak, slow, recently-missed, and never-seen positions come up more
 * often; mastered positions still resurface after a few days away so recall is
 * reviewed instead of assumed.
 */

/** Need weight keyed by fretboard cell id (`standard:<string>:<fret>`). */
export type CellNeedWeights = Readonly<Record<FretboardCellId, number>>;

export const ADAPTIVE_UNSEEN_WEIGHT = 1;
export const ADAPTIVE_LOW_EVIDENCE_WEIGHT = 0.85;
export const ADAPTIVE_MIN_WEIGHT = 0.12;
export const ADAPTIVE_MAX_WEIGHT = 1.4;
/** Share of picks that ignore weights entirely, so runs never feel like a loop of the same three frets. */
export const ADAPTIVE_EXPLORATION_RATE = 0.2;

const DAY_MS = 86_400_000;
const STALE_REVIEW_BONUS_PER_DAY = 0.06;
const STALE_REVIEW_BONUS_MAX = 0.35;
const RECENT_MISS_BONUS = 0.2;
const STRONG_CELL_SCORE = 700;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function daysSince(isoTimestamp: string, now: Date): number {
  const then = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(then)) return 0;
  return Math.max(0, (now.getTime() - then) / DAY_MS);
}

export function getCellNeedWeight(record: CellProgressRecord | null | undefined, now: Date = new Date()): number {
  if (!record || record.resolvedTargets <= 0) {
    // Wrong taps logged against a cell that has never been asked still mark it as shaky.
    return record && record.adjacentWrongTaps + record.otherWrongTaps > 0 ? ADAPTIVE_MAX_WEIGHT : ADAPTIVE_UNSEEN_WEIGHT;
  }

  const fluency = calculateCellFluency(record);
  const lastOutcome = record.recentResolutions.at(-1)?.outcome;
  const recentMissBonus = lastOutcome === "miss" ? RECENT_MISS_BONUS : 0;

  if (fluency.score === null) {
    return clamp(ADAPTIVE_LOW_EVIDENCE_WEIGHT + recentMissBonus, ADAPTIVE_MIN_WEIGHT, ADAPTIVE_MAX_WEIGHT);
  }

  const weakness = 1 - fluency.score / 1000;
  const base = ADAPTIVE_MIN_WEIGHT + (1 - ADAPTIVE_MIN_WEIGHT) * Math.pow(weakness, 0.8);
  // Spaced review: strong cells drift back into rotation the longer they go unpracticed.
  const reviewBonus = fluency.score >= STRONG_CELL_SCORE
    ? Math.min(STALE_REVIEW_BONUS_MAX, daysSince(record.lastPracticedAt, now) * STALE_REVIEW_BONUS_PER_DAY)
    : 0;

  return clamp(base + reviewBonus + recentMissBonus, ADAPTIVE_MIN_WEIGHT, ADAPTIVE_MAX_WEIGHT);
}

export function buildCellNeedWeights(records: readonly CellProgressRecord[], now: Date = new Date()): CellNeedWeights | null {
  if (records.length === 0) return null;
  return Object.fromEntries(records.map((record) => [record.cellId, getCellNeedWeight(record, now)]));
}

type WeightedCandidate = { targetKey: string };

/**
 * Sample one candidate. Cells without a record count as unseen. `random` is
 * injectable so selection is deterministic under test.
 */
export function pickAdaptiveCandidate<T extends WeightedCandidate>(
  candidates: readonly T[],
  weights: CellNeedWeights,
  random: () => number = Math.random,
  explorationRate = ADAPTIVE_EXPLORATION_RATE,
): T {
  if (candidates.length === 1) return candidates[0];
  if (random() < explorationRate) {
    return candidates[Math.floor(random() * candidates.length)];
  }

  const candidateWeights = candidates.map((candidate) => weights[candidate.targetKey as FretboardCellId] ?? ADAPTIVE_UNSEEN_WEIGHT);
  const total = candidateWeights.reduce((sum, weight) => sum + weight, 0);
  let cursor = random() * total;
  for (let index = 0; index < candidates.length; index += 1) {
    cursor -= candidateWeights[index];
    if (cursor <= 0) return candidates[index];
  }
  return candidates[candidates.length - 1];
}

export type WeakSpot = {
  cellId: FretboardCellId;
  stringIndex: number;
  fret: number;
  note: string;
  need: number;
  fluencyScore: number | null;
  attempts: number;
  accuracy: number;
  /** The note most often tapped by mistake when this position was asked. */
  mostConfusedWith: string | null;
};

export function getMostConfusedNote(record: CellProgressRecord): string | null {
  const confusions = Object.entries(record.confusedNotes ?? {});
  if (confusions.length === 0) return null;
  const [note, count] = confusions.reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return count >= 1 ? note : null;
}

/**
 * The positions most worth practicing next, weakest first. Only cells the
 * player has actually been asked count: a never-seen cell is unknown, not weak.
 */
export function getWeakSpots(
  records: readonly CellProgressRecord[],
  options: {
    strings?: readonly number[];
    notes?: readonly (Note | string)[];
    limit?: number;
    minNeed?: number;
    now?: Date;
  } = {},
): WeakSpot[] {
  const { strings, notes, limit = 3, minNeed = 0.45, now = new Date() } = options;
  return records
    .filter((record) => record.resolvedTargets > 0)
    .filter((record) => !strings || strings.includes(record.stringIndex))
    .filter((record) => !notes || notes.includes(record.noteName))
    .map((record): WeakSpot => {
      const fluency = calculateCellFluency(record);
      return {
        cellId: record.cellId,
        stringIndex: record.stringIndex,
        fret: record.fret,
        note: record.noteName,
        need: getCellNeedWeight(record, now),
        fluencyScore: fluency.score,
        attempts: record.resolvedTargets,
        accuracy: Math.round((record.correctHits / record.resolvedTargets) * 100),
        mostConfusedWith: getMostConfusedNote(record),
      };
    })
    .filter((spot) => spot.need >= minNeed)
    .sort((a, b) => b.need - a.need || a.accuracy - b.accuracy || a.stringIndex - b.stringIndex || a.fret - b.fret)
    .slice(0, limit);
}
