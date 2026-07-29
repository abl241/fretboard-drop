import {
  GUITAR_STRINGS,
  SUPPORTED_FRET_RANGE,
} from "../config/staffReadingConfig";
import type { FretRange, GuitarStringId } from "../types";

type PracticeFretboardProps = {
  positionRange: FretRange;
  selectedStrings: readonly GuitarStringId[];
  interactive?: boolean;
  targetStringId?: GuitarStringId | null;
  onPlayPosition?: (stringId: GuitarStringId, fret: number) => void;
};

export function PracticeFretboard({
  positionRange,
  selectedStrings,
  interactive = false,
  targetStringId = null,
  onPlayPosition,
}: PracticeFretboardProps) {
  const displayStrings = [...GUITAR_STRINGS].reverse();
  const fretNumbers = Array.from(
    { length: SUPPORTED_FRET_RANGE.end + 1 },
    (_, fret) => fret,
  );
  const targetString = GUITAR_STRINGS.find(
    (guitarString) => guitarString.id === targetStringId,
  );

  return (
    <section
      className="staff-reading-fretboard-card"
      aria-labelledby="fretboard-preview-title"
    >
      <div className="staff-reading-panel-heading">
        <div>
          <p className="staff-reading-eyebrow">
            {interactive ? "Play the active note" : "Practice area"}
          </p>
          <h2 id="fretboard-preview-title">Guitar Fretboard</h2>
        </div>
        <p className="staff-reading-range-summary">
          {targetString
            ? `Target string · ${targetString.fullLabel}`
            : `Frets ${positionRange.start}–${positionRange.end}`}
        </p>
      </div>

      <div className="staff-reading-neck-wrap">
        <div className="staff-reading-string-labels" aria-hidden="true">
          {displayStrings.map((guitarString) => {
            const selected = selectedStrings.includes(guitarString.id);
            const isTarget = guitarString.id === targetStringId;
            return (
              <span
                key={guitarString.id}
                className={`${selected ? "is-selected" : ""}${
                  isTarget ? " is-target" : ""
                }`}
              >
                {guitarString.label}
              </span>
            );
          })}
        </div>

        <div
          className="staff-reading-neck"
          aria-label={
            interactive
              ? "Interactive six-string fretboard"
              : "Six-string fretboard preview"
          }
        >
          {displayStrings.map((guitarString) => {
            const selected = selectedStrings.includes(guitarString.id);
            const isTarget = guitarString.id === targetStringId;
            return (
              <div
                key={guitarString.id}
                className={`staff-reading-string-row${
                  selected ? " is-selected" : ""
                }${isTarget ? " is-target" : ""}`}
              >
                {fretNumbers.map((fret) => {
                  const inPosition =
                    fret >= positionRange.start && fret <= positionRange.end;
                  const enabled = interactive && selected && inPosition;
                  return (
                    <button
                      key={fret}
                      type="button"
                      className={`staff-reading-fret${
                        inPosition ? " is-in-position" : ""
                      }`}
                      aria-label={`Play ${guitarString.fullLabel} string at fret ${fret}`}
                      disabled={!enabled}
                      onClick={() => onPlayPosition?.(guitarString.id, fret)}
                    />
                  );
                })}
              </div>
            );
          })}

          <div className="staff-reading-fret-markers" aria-hidden="true">
            {[3, 5, 7, 9, 12].map((fret) => (
              <span
                key={fret}
                className={fret === 12 ? "is-double" : ""}
                style={{
                  left: `${((fret + 0.5) / (SUPPORTED_FRET_RANGE.end + 1)) * 100}%`,
                }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="staff-reading-fret-numbers" aria-label="Fret numbers">
        <span className="staff-reading-fret-number-spacer" aria-hidden="true" />
        {fretNumbers.map((fret) => (
          <span
            key={fret}
            className={
              fret >= positionRange.start && fret <= positionRange.end
                ? "is-in-position"
                : ""
            }
          >
            {fret}
          </span>
        ))}
      </div>

      <p className="staff-reading-fretboard-note">
        {interactive
          ? "Choose a highlighted fret before the note reaches the Capture Line."
          : "Selected strings and position are highlighted; the answer fret stays hidden."}
      </p>
    </section>
  );
}
