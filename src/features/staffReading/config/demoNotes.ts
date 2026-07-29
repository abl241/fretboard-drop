import type { StaffReadingMode } from "../types";

export type DemoStaffNote = {
  id: string;
  /** Diatonic steps above the treble staff's bottom E4 line. */
  staffStep: number;
  /** Independent normalized horizontal position within the notation lane. */
  normalizedX: number;
  duration: "quarter" | "eighth" | "half";
  beamGroup?: string;
};

export const DEMO_NOTES: Record<StaffReadingMode, readonly DemoStaffNote[]> = {
  "note-hunt": [
    { id: "hunt-c4", staffStep: -2, normalizedX: 0.25, duration: "quarter" },
    { id: "hunt-f4", staffStep: 1, normalizedX: 0.43, duration: "quarter" },
    { id: "hunt-b4", staffStep: 4, normalizedX: 0.61, duration: "half" },
    { id: "hunt-e5", staffStep: 7, normalizedX: 0.78, duration: "quarter" },
  ],
  "rhythm-challenge": [
    { id: "rhythm-d4", staffStep: -1, normalizedX: 0.23, duration: "quarter" },
    { id: "rhythm-g4-a", staffStep: 2, normalizedX: 0.39, duration: "eighth", beamGroup: "pair-1" },
    { id: "rhythm-a4-a", staffStep: 3, normalizedX: 0.45, duration: "eighth", beamGroup: "pair-1" },
    { id: "rhythm-d5", staffStep: 6, normalizedX: 0.61, duration: "half" },
    { id: "rhythm-f5-a", staffStep: 8, normalizedX: 0.76, duration: "eighth", beamGroup: "pair-2" },
    { id: "rhythm-e5-a", staffStep: 7, normalizedX: 0.82, duration: "eighth", beamGroup: "pair-2" },
  ],
};

