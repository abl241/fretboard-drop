import { ArrowLeft, Music2, Play } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
} from "react";
import { NoteHuntResults } from "./components/NoteHuntResults";
import { PracticeFretboard } from "./components/PracticeFretboard";
import { PracticeSettings } from "./components/PracticeSettings";
import { TrebleStaff } from "./components/TrebleStaff";
import {
  DEFAULT_PLAY_BOUNDARY,
  MODE_PRESENTATION,
} from "./config/staffReadingConfig";
import {
  createInitialNoteHuntGameState,
  getActiveNote,
  getNoteHuntAccuracy,
  getNoteHuntElapsedMs,
  getNoteHuntWave,
  noteHuntGameReducer,
} from "./noteHuntGame";
import {
  generateNoteHuntSequence,
  getEligibleNoteHuntTargets,
} from "./noteHuntModel";
import { getPositionRange } from "./staffReadingSettings";
import type {
  GuitarStringId,
  PracticeSettings as PracticeSettingsState,
  StaffReadingMode,
} from "./types";
import "./staffReading.css";

const INITIAL_SETTINGS: PracticeSettingsState = {
  mode: "note-hunt",
  positionPreset: "first",
  customRange: { start: 0, end: 7 },
  stringRule: "exact-string",
  selectedStrings: ["low-e", "a", "d", "g", "b", "high-e"],
  noteSelection: "natural",
  selectedPitchClasses: [0, 2, 4, 5, 7, 9, 11],
  selectedOctaves: [3],
  accidentals: "none",
  duration: "quarter",
  practiceLength: 12,
  playBoundary: { ...DEFAULT_PLAY_BOUNDARY },
};

function formatHudTime(elapsedMs: number) {
  return `${Math.floor(elapsedMs / 1000)}s`;
}

export function StaffReadingPage({ onBack }: { onBack: () => void }) {
  const [settings, setSettings] =
    useState<PracticeSettingsState>(INITIAL_SETTINGS);
  const [game, dispatch] = useReducer(
    noteHuntGameReducer,
    undefined,
    createInitialNoteHuntGameState,
  );
  const [clockNow, setClockNow] = useState(() => performance.now());
  const presentation = MODE_PRESENTATION[settings.mode];
  const positionRange = useMemo(
    () => getPositionRange(settings.positionPreset, settings.customRange),
    [settings.customRange, settings.positionPreset],
  );
  const eligibleTargets = useMemo(
    () => getEligibleNoteHuntTargets(settings, positionRange),
    [positionRange, settings],
  );
  const activeNote = getActiveNote(game);
  const wave = getNoteHuntWave(game);
  const elapsedMs = getNoteHuntElapsedMs(game, clockNow);
  const isSetup = game.phase === "settings";
  const isLiveFlow =
    settings.mode === "note-hunt" &&
    (game.phase === "countdown" || game.phase === "playing");

  useEffect(() => {
    if (game.phase !== "countdown") {
      return;
    }

    const timer = window.setTimeout(() => {
      dispatch({
        type: "COUNTDOWN_STEP",
        runId: game.runId,
        now: performance.now(),
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [game.countdownValue, game.phase, game.runId]);

  useEffect(() => {
    if (game.phase !== "playing" || game.lifecycle.status !== "pause") {
      return;
    }

    const pause = game.lifecycle;
    const delay = Math.max(0, pause.until - performance.now());
    const timer = window.setTimeout(() => {
      dispatch({
        type: "ACTIVATE_NEXT",
        runId: game.runId,
        noteId: pause.nextNoteId,
        now: performance.now(),
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [game.lifecycle, game.phase, game.runId]);

  useEffect(() => {
    if (game.phase !== "playing") {
      return;
    }

    setClockNow(performance.now());
    const timer = window.setInterval(() => {
      setClockNow(performance.now());
    }, 250);
    return () => window.clearInterval(timer);
  }, [game.phase]);

  function selectMode(mode: StaffReadingMode) {
    if (!isSetup) {
      return;
    }
    setSettings((current) => ({ ...current, mode }));
  }

  const startPractice = useCallback(() => {
    const notes = generateNoteHuntSequence(settings, positionRange);
    if (notes.length === 0) {
      return;
    }
    dispatch({ type: "START", notes });
  }, [positionRange, settings]);

  const missActiveNote = useCallback(
    (noteId: string) => {
      dispatch({
        type: "MISS_ACTIVE_NOTE",
        runId: game.runId,
        noteId,
        now: performance.now(),
      });
    },
    [game.runId],
  );

  function playPosition(stringId: GuitarStringId, fret: number) {
    if (!activeNote) {
      return;
    }
    dispatch({
      type: "PLAY_POSITION",
      runId: game.runId,
      noteId: activeNote.id,
      position: { stringId, fret },
      now: performance.now(),
    });
  }

  function returnToSettings() {
    dispatch({ type: "RETURN_TO_SETTINGS" });
  }

  const phaseLabel =
    game.phase === "settings"
      ? settings.mode === "rhythm-challenge"
        ? "Setup preview"
        : "Ready to practice"
      : game.phase === "countdown"
        ? "Starting"
        : game.phase === "playing"
          ? "Practice live"
          : "Run complete";
  const pauseMessage =
    game.lifecycle.status === "pause"
      ? game.lifecycle.kind === "between-waves"
        ? `Wave ${wave.currentWave - 1} complete. Wave ${wave.currentWave} incoming…`
        : "Next note incoming…"
      : null;

  return (
    <div
      className={`staff-reading-page staff-reading-page--${settings.mode}`}
      data-mode={settings.mode}
      data-phase={game.phase}
    >
      <header className="staff-reading-header">
        <div className="staff-reading-header-left">
          <button
            type="button"
            className="staff-reading-back"
            onClick={onBack}
            aria-label="Back to mode selection"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <span className="staff-reading-title-icon" aria-hidden="true">
            <Music2 />
          </span>
          <div>
            <p>Fretboard Drop</p>
            <h1>Staff Reading</h1>
          </div>
        </div>

        <label className="staff-reading-mode-select">
          <span>Current mode</span>
          <select
            value={settings.mode}
            disabled={!isSetup}
            onChange={(event) =>
              selectMode(event.currentTarget.value as StaffReadingMode)
            }
          >
            <option value="note-hunt">Note Hunt</option>
            <option value="rhythm-challenge">Rhythm Challenge</option>
          </select>
        </label>

        <div className="staff-reading-mode-badge" aria-live="polite">
          <strong>{presentation.secondaryLabel}</strong>
          <span>{phaseLabel}</span>
        </div>
      </header>

      <main className="staff-reading-main">
        {game.phase === "results" ? (
          <NoteHuntResults
            game={game}
            onPlayAgain={startPractice}
            onReturnToSettings={returnToSettings}
          />
        ) : (
          <>
            <section
              className="staff-reading-objective"
              aria-labelledby="staff-reading-objective-title"
            >
              <span>Objective</span>
              <div>
                <h2 id="staff-reading-objective-title">
                  {presentation.label}
                </h2>
                <p>{presentation.instruction}</p>
              </div>
              <p className="staff-reading-static-label">
                {isLiveFlow
                  ? `Note ${Math.min(game.activeIndex + 1, game.notes.length)} of ${game.notes.length}`
                  : settings.mode === "rhythm-challenge"
                    ? "Preview only"
                    : `${eligibleTargets.length} playable targets`}
              </p>
            </section>

            {isLiveFlow ? (
              <section
                className="staff-reading-hud"
                aria-label="Note Hunt progress"
              >
                <div>
                  <span>Score</span>
                  <strong>{game.score.toLocaleString()}</strong>
                </div>
                <div>
                  <span>Accuracy</span>
                  <strong>{getNoteHuntAccuracy(game).toFixed(0)}%</strong>
                </div>
                <div>
                  <span>Combo</span>
                  <strong>{game.combo}</strong>
                </div>
                <div>
                  <span>Wave</span>
                  <strong>
                    {wave.currentWave}/{wave.totalWaves}
                  </strong>
                </div>
                <div>
                  <span>Time</span>
                  <strong>{formatHudTime(elapsedMs)}</strong>
                </div>
              </section>
            ) : null}

            <div className="staff-reading-preview-wrap">
              <div className="staff-reading-preview-stack">
                <TrebleStaff
                  mode={settings.mode}
                  playBoundary={settings.playBoundary}
                  gameplay={
                    isLiveFlow
                      ? {
                          activeNote,
                          onMiss: missActiveNote,
                        }
                      : undefined
                  }
                />
                <PracticeFretboard
                  positionRange={positionRange}
                  selectedStrings={settings.selectedStrings}
                  interactive={
                    game.phase === "playing" && activeNote !== null
                  }
                  targetStringId={
                    settings.stringRule === "exact-string"
                      ? (activeNote?.sourceStringId ?? null)
                      : null
                  }
                  onPlayPosition={playPosition}
                />
              </div>

              {game.phase === "countdown" ? (
                <div
                  className="staff-reading-countdown"
                  role="status"
                  aria-live="assertive"
                >
                  <span>Get ready</span>
                  <strong>{game.countdownValue}</strong>
                </div>
              ) : null}
            </div>

            {game.phase === "playing" ? (
              <div
                className={`staff-reading-feedback${
                  game.feedback
                    ? ` is-${game.feedback.tone}`
                    : ""
                }`}
                role="status"
                aria-live="polite"
              >
                {pauseMessage
                  ? `${game.feedback?.message ?? ""} ${pauseMessage}`.trim()
                  : game.feedback?.message ??
                  (activeNote
                    ? settings.stringRule === "exact-string"
                      ? "Read the staff, then play the note on the highlighted target string."
                      : "Read the staff, then play the pitch on any highlighted string."
                    : "Preparing the run…")}
              </div>
            ) : null}

            {isSetup ? (
              <>
                <PracticeSettings
                  settings={settings}
                  onChange={setSettings}
                />

                {settings.mode === "note-hunt" ? (
                  <section className="staff-reading-start-panel">
                    <div>
                      <p className="staff-reading-eyebrow">Ready</p>
                      <h2>Start a {settings.practiceLength}-note hunt</h2>
                      <p>
                        Notes arrive in waves of four. Timing is not graded—play
                        each pitch anywhere before the Capture Line.
                      </p>
                      {eligibleTargets.length === 0 ? (
                        <p className="staff-reading-start-error" role="alert">
                          No playable notes match the current strings, position,
                          octaves, note choices, and accidentals.
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="staff-reading-primary-action"
                      disabled={eligibleTargets.length === 0}
                      onClick={startPractice}
                    >
                      <Play aria-hidden="true" />
                      Start Practice
                    </button>
                  </section>
                ) : (
                  <p className="staff-reading-preview-only-notice">
                    Rhythm Challenge is preview-only in this phase. No rhythm
                    grading or timed input is active.
                  </p>
                )}
              </>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
