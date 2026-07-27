/** Shared 13-column fretboard grid (label + frets 0–11). Uses CSS var for landscape label width. */
export const DROP_FRETBOARD_GRID_COLS =
  "grid grid-cols-[var(--drop-fretboard-label-width,2rem)_repeat(12,minmax(0,1fr))]";

export const DROP_FRETBOARD_ROW_GRID = `${DROP_FRETBOARD_GRID_COLS} col-span-full`;
