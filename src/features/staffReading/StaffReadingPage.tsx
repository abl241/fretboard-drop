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
  RHYTHM_BPM_DEFAULT,
} from "./config/staffReadingConfig";
import {
  createInitialStaffReadingGameState,
  getActiveNote,
  getStaffReadingAccuracy,
  getNoteHuntElapsedMs,
  getNoteHuntWave,
  staffReadingGameReducer,
} from "./noteHuntGame";
import {
  generateNoteHuntSequence,
  getEligibleNoteHuntTargets,
} from "./noteHuntModel";
import { getPositionRange } from "./staffReadingSettings";
import {
  readStaffReadingPreferences,
  writeStaffReadingPreferences,
} from "./staffReadingPreferences";
import {
  prepareRhythmMetronome,
  startRhythmMetronome,
  stopRhythmMetronome,
} from "./rhythmMetronome";
import type {
  GuitarStringId,
  PracticeSettings as PracticeSettingsState,
  StaffReadingMode,
} from "./types";
import "./staffReading.css";

function createInitialSettings(): PracticeSettingsState {
  const preferences =
    typeof window === "undefined"
      ? {
          bpm: RHYTHM_BPM_DEFAULT,
          metronomeEnabled: false,
          timingFeedbackEnabled: true,
        }
      : readStaffReadingPreferences();

  return {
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
    ...preferences,
  };
}

function formatHudTime(elapsedMs: number) {
  return `${Math.floor(elapsedMs / 1000)}s`;
}

export function StaffReadingPage({ onBack }: { onBack: () => void }) {
  const [settings, setSettings] =
    useState<PracticeSettingsState>(createInitialSettings);
  const [game, dispatch] = useReducer(
    staffReadingGameReducer,
    undefined,
    createInitialStaffReadingGameState,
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
    game.phase === "countdown" || game.phase === "playing";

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
    if (
      game.phase !== "playing" ||
      game.lifecycle.status !== "active" ||
      game.lifecycle.timing.kind !== "rhythm"
    ) {
      return;
    }

    const active = game.lifecycle;
    const missAt = game.lifecycle.timing.missAt;
    const delay = Math.max(
      0,
      missAt - performance.now(),
    );
    const timer = window.setTimeout(() => {
      dispatch({
        type: "MISS_ACTIVE_NOTE",
        runId: game.runId,
        noteId: active.noteId,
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

  useEffect(() => {
    if (
      game.phase !== "playing" ||
      game.mode !== "rhythm-challenge" ||
      !settings.metronomeEnabled
    ) {
      stopRhythmMetronome();
      return;
    }

    startRhythmMetronome(
      game.bpm,
      game.runStartedAt ?? performance.now(),
    );
    return stopRhythmMetronome;
  }, [
    game.bpm,
    game.mode,
    game.phase,
    game.runId,
    game.runStartedAt,
    settings.metronomeEnabled,
  ]);

  function selectMode(mode: StaffReadingMode) {
    if (!isSetup) {
      return;
    }
    setSettings((current) => ({ ...current, mode }));
  }

  function updateSettings(nextSettings: PracticeSettingsState) {
    setSettings(nextSettings);
    writeStaffReadingPreferences({
      bpm: nextSettings.bpm,
      metronomeEnabled: nextSettings.metronomeEnabled,
      timingFeedbackEnabled: nextSettings.timingFeedbackEnabled,
    });
  }

  const startPractice = useCallback(() => {
    const notes = generateNoteHuntSequence(settings, positionRange);
    if (notes.length === 0) {
      return;
    }
    if (
      settings.mode === "rhythm-challenge" &&
      settings.metronomeEnabled
    ) {
      void prepareRhythmMetronome();
    }
    dispatch({
      type: "START",
      notes,
      mode: settings.mode,
      bpm: settings.bpm,
    });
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
      ? "Ready to practice"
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
  const visibleFeedbackMessage =
    game.feedback &&
    settings.mode === "rhythm-challenge" &&
    !settings.timingFeedbackEnabled
      ? game.feedback.tone === "try-again" ||
        game.feedback.tone === "miss" ||
        game.feedback.tone === "too-early"
        ? "Not scored"
        : "Note scored"
      : game.feedback?.message;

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
                    ? `${eligibleTargets.length} playable rhythm targets`
                    : `${eligibleTargets.length} playable targets`}
              </p>
            </section>

            {isLiveFlow ? (
              <section
                className="staff-reading-hud"
                aria-label={`${presentation.label} progress`}
              >
                <div>
                  <span>Score</span>
                  <strong>{game.score.toLocaleString()}</strong>
                </div>
                <div>
                  <span>Accuracy</span>
                  <strong>{getStaffReadingAccuracy(game).toFixed(0)}%</strong>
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
                  bpm={settings.bpm}
                  metronomeEnabled={settings.metronomeEnabled}
                  gameplay={
                    isLiveFlow
                      ? {
                          activeNote,
                          notes: game.notes,
                          rhythmTimeline: game.rhythmTimeline,
                          activeIndex: game.activeIndex,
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
                  <strong>
                    {game.countdownValue === 0
                      ? "Play"
                      : game.countdownValue}
                  </strong>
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
                  ? `${visibleFeedbackMessage ?? ""} ${pauseMessage}`.trim()
                  : visibleFeedbackMessage
                    ? visibleFeedbackMessage
                    : activeNote
                    ? settings.mode === "rhythm-challenge"
                      ? "Play the correct pitch as it reaches the Hit Zone."
                      : settings.stringRule === "exact-string"
                        ? "Read the staff, then play the note on the highlighted target string."
                        : "Read the staff, then play the pitch on any highlighted string."
                    : "Preparing the run…"}
              </div>
            ) : null}

            {isSetup ? (
              <>
                <PracticeSettings
                  settings={settings}
                  onChange={updateSettings}
                />

                <section className="staff-reading-start-panel">
                  <div>
                    <p className="staff-reading-eyebrow">Ready</p>
                    <h2>
                      Start a {settings.practiceLength}-note{" "}
                      {settings.mode === "note-hunt"
                        ? "hunt"
                        : "rhythm challenge"}
                    </h2>
                    <p>
                      {settings.mode === "note-hunt" ? (
                        <>
                          Notes arrive in waves of four. Timing is not
                          graded—play each pitch anywhere before the Capture
                          Line.
                        </>
                      ) : (
                        <>
                          Written duration sets each note’s travel time. Play the
                          right pitch when it reaches the Hit Zone at{" "}
                          {settings.bpm} BPM.
                        </>
                      )}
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
                    Start{" "}
                    {settings.mode === "note-hunt"
                      ? "Practice"
                      : "Rhythm Challenge"}
                  </button>
                </section>
              </>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
