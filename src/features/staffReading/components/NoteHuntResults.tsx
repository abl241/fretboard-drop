import { ArrowLeft, RotateCcw, Trophy } from "lucide-react";
import {
  getNoteHuntAccuracy,
  getNoteHuntElapsedMs,
  type NoteHuntGameState,
} from "../noteHuntGame";

function formatElapsedTime(elapsedMs: number) {
  const totalSeconds = Math.max(0, Math.round(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function NoteHuntResults({
  game,
  onPlayAgain,
  onReturnToSettings,
}: {
  game: NoteHuntGameState;
  onPlayAgain: () => void;
  onReturnToSettings: () => void;
}) {
  const accuracy = getNoteHuntAccuracy(game);
  const elapsed = getNoteHuntElapsedMs(game, game.finishedAt ?? 0);
  const isRhythm = game.mode === "rhythm-challenge";

  return (
    <section className="staff-reading-results" aria-labelledby="staff-reading-results-title">
      <span className="staff-reading-results-icon" aria-hidden="true">
        <Trophy />
      </span>
      <p className="staff-reading-eyebrow">Practice complete</p>
      <h2 id="staff-reading-results-title">
        {isRhythm ? "Rhythm Challenge Results" : "Note Hunt Results"}
      </h2>
      <p className="staff-reading-results-summary">
        You finished all {game.notes.length} notes across the configured waves.
      </p>

      <div className="staff-reading-results-score">
        <span>Final score</span>
        <strong>{game.score.toLocaleString()}</strong>
      </div>

      <dl className="staff-reading-results-grid">
        <div>
          <dt>Accuracy</dt>
          <dd>{accuracy.toFixed(0)}%</dd>
        </div>
        {isRhythm ? (
          <>
            <div>
              <dt>Perfect</dt>
              <dd>{game.rhythmTiming.perfect}</dd>
            </div>
            <div>
              <dt>Good</dt>
              <dd>{game.rhythmTiming.good}</dd>
            </div>
            <div>
              <dt>Early</dt>
              <dd>{game.rhythmTiming.early}</dd>
            </div>
            <div>
              <dt>Late</dt>
              <dd>{game.rhythmTiming.late}</dd>
            </div>
          </>
        ) : (
          <div>
            <dt>Notes hit</dt>
            <dd>{game.hits}</dd>
          </div>
        )}
        <div>
          <dt>Misses</dt>
          <dd>{game.misses}</dd>
        </div>
        <div>
          <dt>Best combo</dt>
          <dd>{game.bestCombo}</dd>
        </div>
        {!isRhythm ? (
          <div>
            <dt>Elapsed time</dt>
            <dd>{formatElapsedTime(elapsed)}</dd>
          </div>
        ) : null}
      </dl>

      <div className="staff-reading-results-actions">
        <button
          type="button"
          className="staff-reading-primary-action"
          onClick={onPlayAgain}
        >
          <RotateCcw aria-hidden="true" />
          Play Again
        </button>
        <button
          type="button"
          className="staff-reading-secondary-action"
          onClick={onReturnToSettings}
        >
          <ArrowLeft aria-hidden="true" />
          Return to Settings
        </button>
      </div>
    </section>
  );
}
