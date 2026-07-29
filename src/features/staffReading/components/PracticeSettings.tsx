import { Crosshair, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  GUITAR_STRINGS,
  MODE_PRESENTATION,
  PLAY_BOUNDARY_LIMITS,
  POSITION_PRESETS,
  PRACTICE_LENGTH_OPTIONS,
  RHYTHM_BPM_MAX,
  RHYTHM_BPM_MIN,
  SUPPORTED_FRET_RANGE,
} from "../config/staffReadingConfig";
import { getPitchClassLabel } from "../noteHuntModel";
import {
  normalizeBoundaryValue,
  resetPlayBoundary,
  toggleRequiredSelection,
  updateCustomFretRange,
} from "../staffReadingSettings";
import type {
  AccidentalSelection,
  DurationSelection,
  NoteSelection,
  PitchClass,
  PracticeLength,
  PracticeSettings as PracticeSettingsState,
  StaffReadingMode,
  StringRule,
} from "../types";

type PracticeSettingsProps = {
  settings: PracticeSettingsState;
  onChange: (settings: PracticeSettingsState) => void;
};

function ChoiceButton<T extends string | number>({
  value,
  selected,
  label,
  detail,
  onSelect,
}: {
  value: T;
  selected: boolean;
  label: string;
  detail?: string;
  onSelect: (value: T) => void;
}) {
  return (
    <button
      type="button"
      className={`staff-reading-choice${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      onClick={() => onSelect(value)}
    >
      <span>{label}</span>
      {detail ? <small>{detail}</small> : null}
    </button>
  );
}

export function PracticeSettings({
  settings,
  onChange,
}: PracticeSettingsProps) {
  function update(patch: Partial<PracticeSettingsState>) {
    onChange({ ...settings, ...patch });
  }

  function selectMode(mode: StaffReadingMode) {
    update({ mode });
  }

  function updateBoundary(normalizedX: number) {
    update({
      playBoundary: {
        ...settings.playBoundary,
        normalizedX: normalizeBoundaryValue(
          normalizedX,
          settings.playBoundary.snapToFret,
        ),
      },
    });
  }

  const boundaryFret = Math.round(
    settings.playBoundary.normalizedX * SUPPORTED_FRET_RANGE.end,
  );

  return (
    <section className="staff-reading-settings" aria-labelledby="practice-settings-title">
      <div className="staff-reading-settings-title">
        <SlidersHorizontal aria-hidden="true" />
        <div>
          <p className="staff-reading-eyebrow">Local setup state</p>
          <h2 id="practice-settings-title">Practice Settings</h2>
        </div>
      </div>

      <div className="staff-reading-settings-grid">
        <fieldset className="staff-reading-setting-card staff-reading-mode-settings">
          <legend>Practice Mode</legend>
          <div className="staff-reading-mode-choices">
            {(["note-hunt", "rhythm-challenge"] as const).map((mode) => (
              <ChoiceButton
                key={mode}
                value={mode}
                selected={settings.mode === mode}
                label={MODE_PRESENTATION[mode].label}
                detail={MODE_PRESENTATION[mode].secondaryLabel}
                onSelect={selectMode}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="staff-reading-setting-card staff-reading-position-settings">
          <legend>Position</legend>
          <div className="staff-reading-position-choices">
            {POSITION_PRESETS.map((preset) => (
              <ChoiceButton
                key={preset.id}
                value={preset.id}
                selected={settings.positionPreset === preset.id}
                label={preset.shortLabel}
                detail={`${preset.range.start}–${preset.range.end}`}
                onSelect={(positionPreset) => update({ positionPreset })}
              />
            ))}
            <ChoiceButton
              value="custom"
              selected={settings.positionPreset === "custom"}
              label="Custom"
              detail="Range"
              onSelect={(positionPreset) => update({ positionPreset })}
            />
          </div>
          {settings.positionPreset === "custom" ? (
            <div className="staff-reading-custom-range">
              <label>
                Start fret
                <input
                  type="number"
                  min={SUPPORTED_FRET_RANGE.start}
                  max={settings.customRange.end}
                  value={settings.customRange.start}
                  onChange={(event) =>
                    update({
                      customRange: updateCustomFretRange(
                        settings.customRange,
                        "start",
                        event.currentTarget.valueAsNumber,
                      ),
                    })
                  }
                />
              </label>
              <span aria-hidden="true">to</span>
              <label>
                End fret
                <input
                  type="number"
                  min={settings.customRange.start}
                  max={SUPPORTED_FRET_RANGE.end}
                  value={settings.customRange.end}
                  onChange={(event) =>
                    update({
                      customRange: updateCustomFretRange(
                        settings.customRange,
                        "end",
                        event.currentTarget.valueAsNumber,
                      ),
                    })
                  }
                />
              </label>
            </div>
          ) : null}
        </fieldset>

        <fieldset className="staff-reading-setting-card">
          <legend>String Rule</legend>
          <div className="staff-reading-two-choices">
            {([
              ["exact-string", "Exact String"],
              ["any-allowed-string", "Any Allowed String"],
            ] as const).map(([value, label]) => (
              <ChoiceButton
                key={value}
                value={value}
                selected={settings.stringRule === value}
                label={label}
                onSelect={(stringRule: StringRule) => update({ stringRule })}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="staff-reading-setting-card">
          <legend>Strings</legend>
          <div className="staff-reading-string-choices">
            {GUITAR_STRINGS.map((guitarString) => (
              <button
                key={guitarString.id}
                type="button"
                className={
                  settings.selectedStrings.includes(guitarString.id)
                    ? "staff-reading-string-choice is-selected"
                    : "staff-reading-string-choice"
                }
                aria-label={guitarString.fullLabel}
                aria-pressed={settings.selectedStrings.includes(guitarString.id)}
                onClick={() =>
                  update({
                    selectedStrings: toggleRequiredSelection(
                      settings.selectedStrings,
                      guitarString.id,
                    ),
                  })
                }
              >
                {guitarString.label}
              </button>
            ))}
          </div>
          <p className="staff-reading-setting-help">At least one string stays selected.</p>
        </fieldset>

        <fieldset className="staff-reading-setting-card">
          <legend>Note Selection</legend>
          <div className="staff-reading-three-choices">
            {([
              ["natural", "Naturals"],
              ["all", "All notes"],
              ["custom", "Custom"],
            ] as const).map(([value, label]) => (
              <ChoiceButton
                key={value}
                value={value}
                selected={settings.noteSelection === value}
                label={label}
                onSelect={(noteSelection: NoteSelection) =>
                  update({ noteSelection })
                }
              />
            ))}
          </div>
          {settings.noteSelection === "custom" ? (
            <div
              className="staff-reading-pitch-class-choices"
              aria-label="Custom notes"
            >
              {Array.from({ length: 12 }, (_, value) => value as PitchClass).map(
                (pitchClass) => (
                  <button
                    key={pitchClass}
                    type="button"
                    className={
                      settings.selectedPitchClasses.includes(pitchClass)
                        ? "staff-reading-string-choice is-selected"
                        : "staff-reading-string-choice"
                    }
                    aria-pressed={settings.selectedPitchClasses.includes(
                      pitchClass,
                    )}
                    onClick={() =>
                      update({
                        selectedPitchClasses: toggleRequiredSelection(
                          settings.selectedPitchClasses,
                          pitchClass,
                        ),
                      })
                    }
                  >
                    {getPitchClassLabel(pitchClass, settings.accidentals)}
                  </button>
                ),
              )}
            </div>
          ) : null}
        </fieldset>

        <fieldset className="staff-reading-setting-card">
          <legend>Octave</legend>
          <div className="staff-reading-four-choices">
            {[2, 3, 4, 5].map((octave) => (
              <ChoiceButton
                key={octave}
                value={octave}
                selected={settings.selectedOctaves.includes(octave)}
                label={String(octave)}
                onSelect={(value) =>
                  update({
                    selectedOctaves: toggleRequiredSelection(
                      settings.selectedOctaves,
                      value,
                    ),
                  })
                }
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="staff-reading-setting-card">
          <legend>Accidentals</legend>
          <div className="staff-reading-four-choices">
            {([
              ["none", "None"],
              ["sharps", "Sharps"],
              ["flats", "Flats"],
              ["both", "Both"],
            ] as const).map(([value, label]) => (
              <ChoiceButton
                key={value}
                value={value}
                selected={settings.accidentals === value}
                label={label}
                onSelect={(accidentals: AccidentalSelection) =>
                  update({ accidentals })
                }
              />
            ))}
          </div>
        </fieldset>

        <fieldset
          className={`staff-reading-setting-card staff-reading-duration-settings${
            settings.mode === "rhythm-challenge" ? " is-primary" : ""
          }`}
        >
          <legend>
            Duration
            {settings.mode === "note-hunt" ? <small>Notation value</small> : null}
          </legend>
          <div className="staff-reading-five-choices">
            {([
              ["quarter", "Quarter"],
              ["eighth", "Eighth"],
              ["half", "Half"],
              ["whole", "Whole"],
              ["mixed", "Mixed"],
            ] as const).map(([value, label]) => (
              <ChoiceButton
                key={value}
                value={value}
                selected={settings.duration === value}
                label={label}
                onSelect={(duration: DurationSelection) => update({ duration })}
              />
            ))}
          </div>
        </fieldset>

        {settings.mode === "rhythm-challenge" ? (
          <fieldset className="staff-reading-setting-card staff-reading-rhythm-settings">
            <legend>Rhythm</legend>
            <div className="staff-reading-tempo-slider">
              <span>
                Tempo
                <output>{settings.bpm} BPM</output>
              </span>
              <input
                id="staff-reading-tempo"
                aria-label="Tempo"
                type="range"
                min={RHYTHM_BPM_MIN}
                max={RHYTHM_BPM_MAX}
                step="1"
                value={settings.bpm}
                onChange={(event) =>
                  update({ bpm: event.currentTarget.valueAsNumber })
                }
              />
            </div>
            <div className="staff-reading-rhythm-toggles">
              <label>
                <input
                  type="checkbox"
                  checked={settings.metronomeEnabled}
                  onChange={(event) =>
                    update({ metronomeEnabled: event.currentTarget.checked })
                  }
                />
                Metronome
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={settings.timingFeedbackEnabled}
                  onChange={(event) =>
                    update({
                      timingFeedbackEnabled: event.currentTarget.checked,
                    })
                  }
                />
                Timing feedback
              </label>
            </div>
          </fieldset>
        ) : null}

        <fieldset className="staff-reading-setting-card">
          <legend>Practice Length</legend>
          <div className="staff-reading-three-choices">
            {PRACTICE_LENGTH_OPTIONS.map((practiceLength) => (
              <ChoiceButton
                key={practiceLength}
                value={practiceLength}
                selected={settings.practiceLength === practiceLength}
                label={`${practiceLength} notes`}
                onSelect={(value: PracticeLength) =>
                  update({ practiceLength: value })
                }
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="staff-reading-setting-card staff-reading-boundary-settings">
          <legend>Play Boundary</legend>
          <div className="staff-reading-boundary-heading">
            <span className="staff-reading-boundary-icon" aria-hidden="true">
              <Crosshair />
            </span>
            <div>
              <strong>
                {settings.mode === "note-hunt" ? "Capture Line" : "Hit Zone"} near fret {boundaryFret}
              </strong>
              <small>One normalized value drives the notation boundary.</small>
            </div>
          </div>
          <label className="staff-reading-boundary-slider">
            Boundary position
            <input
              type="range"
              min={PLAY_BOUNDARY_LIMITS.min}
              max={PLAY_BOUNDARY_LIMITS.max}
              step={settings.playBoundary.snapToFret ? 1 / SUPPORTED_FRET_RANGE.end : 0.01}
              value={settings.playBoundary.normalizedX}
              onChange={(event) =>
                updateBoundary(event.currentTarget.valueAsNumber)
              }
            />
          </label>
          <div className="staff-reading-boundary-actions">
            <label className="staff-reading-snap-toggle">
              <input
                type="checkbox"
                checked={settings.playBoundary.snapToFret}
                onChange={(event) => {
                  const snapToFret = event.currentTarget.checked;
                  update({
                    playBoundary: {
                      snapToFret,
                      normalizedX: normalizeBoundaryValue(
                        settings.playBoundary.normalizedX,
                        snapToFret,
                      ),
                    },
                  });
                }}
              />
              Snap to fret
            </label>
            <button
              type="button"
              className="staff-reading-reset-button"
              onClick={() => update({ playBoundary: resetPlayBoundary() })}
            >
              <RotateCcw aria-hidden="true" />
              Reset
            </button>
          </div>
          <span className="staff-reading-normalized-value">
            normalizedX {settings.playBoundary.normalizedX.toFixed(2)}
          </span>
        </fieldset>
      </div>

      <p className="staff-reading-settings-footnote">
        {settings.mode === "note-hunt"
          ? "These settings define every note in the next Note Hunt run."
          : "Tempo and written duration set each note’s travel time to the Hit Zone."}
      </p>
    </section>
  );
}
