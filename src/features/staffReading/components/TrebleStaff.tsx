import {
  useEffect,
  useState,
  type CSSProperties,
} from "react";
import { DEMO_NOTES, type DemoStaffNote } from "../config/demoNotes";
import {
  MODE_PRESENTATION,
  NOTE_HUNT_START_NORMALIZED_X,
  RHYTHM_ENTRY_NORMALIZED_X,
} from "../config/staffReadingConfig";
import {
  getNoteTravelDurationMs,
  type RhythmTimelineEntry,
} from "../noteHuntGame";
import type { NoteHuntNote } from "../noteHuntModel";
import { getVisibleRhythmNotes } from "../rhythmVisualProjection";
import type {
  NoteDuration,
  PlayBoundarySettings,
  StaffReadingMode,
} from "../types";

const STAFF_LEFT = 108;
const STAFF_WIDTH = 852;
const STAFF_BOTTOM_Y = 158;
const LINE_GAP = 22;
const STAFF_STEP_HEIGHT = LINE_GAP / 2;

type StaffVisualNote = {
  staffStep: number;
  duration: NoteDuration;
  accidentalGlyph?: "♯" | "♭" | null;
  beamGroup?: string;
};

type AnimatedNoteStyle = CSSProperties & {
  "--staff-note-travel-x": string;
};

function getNoteX(note: DemoStaffNote) {
  return STAFF_LEFT + note.normalizedX * STAFF_WIDTH;
}

function getNoteY(staffStep: number) {
  return STAFF_BOTTOM_Y - staffStep * STAFF_STEP_HEIGHT;
}

function getLedgerSteps(staffStep: number) {
  const ledgerSteps: number[] = [];

  if (staffStep <= -2) {
    for (let step = -2; step >= staffStep; step -= 2) {
      ledgerSteps.push(step);
    }
  }

  if (staffStep >= 10) {
    for (let step = 10; step <= staffStep; step += 2) {
      ledgerSteps.push(step);
    }
  }

  return ledgerSteps;
}

function StaffNoteGlyph({
  note,
  x,
}: {
  note: StaffVisualNote;
  x: number;
}) {
  const y = getNoteY(note.staffStep);
  const stemDown = note.staffStep >= 4;
  const stemX = x + (stemDown ? -9 : 9);
  const stemEndY = y + (stemDown ? 42 : -42);

  return (
    <g className="staff-reading-note" data-duration={note.duration}>
      {getLedgerSteps(note.staffStep).map((step) => (
        <line
          key={step}
          className="staff-reading-ledger"
          x1={x - 18}
          x2={x + 18}
          y1={STAFF_BOTTOM_Y - step * STAFF_STEP_HEIGHT}
          y2={STAFF_BOTTOM_Y - step * STAFF_STEP_HEIGHT}
        />
      ))}
      {note.accidentalGlyph ? (
        <text className="staff-reading-accidental" x={x - 28} y={y + 7}>
          {note.accidentalGlyph}
        </text>
      ) : null}
      <ellipse
        className={
          note.duration === "half" || note.duration === "whole"
            ? "staff-reading-notehead staff-reading-notehead--open"
            : "staff-reading-notehead"
        }
        cx={x}
        cy={y}
        rx="10"
        ry="7"
        transform={`rotate(-18 ${x} ${y})`}
      />
      {note.duration !== "whole" ? (
        <line
          className="staff-reading-stem"
          x1={stemX}
          x2={stemX}
          y1={y}
          y2={stemEndY}
        />
      ) : null}
      {note.duration === "eighth" && !note.beamGroup ? (
        <path
          className="staff-reading-flag"
          d={`M ${stemX} ${stemEndY} q ${stemDown ? -18 : 18} 11 ${
            stemDown ? -13 : 13
          } 25`}
        />
      ) : null}
    </g>
  );
}

function BeamGroups({ notes }: { notes: readonly DemoStaffNote[] }) {
  const groupIds = Array.from(
    new Set(notes.flatMap((note) => (note.beamGroup ? [note.beamGroup] : []))),
  );

  return groupIds.map((groupId) => {
    const groupedNotes = notes.filter((note) => note.beamGroup === groupId);
    if (groupedNotes.length < 2) {
      return null;
    }

    const first = groupedNotes[0];
    const last = groupedNotes[groupedNotes.length - 1];
    const stemsDown = first.staffStep >= 4;
    const firstX = getNoteX(first) + (stemsDown ? -9 : 9);
    const lastX = getNoteX(last) + (stemsDown ? -9 : 9);
    const firstBeamY = getNoteY(first.staffStep) + (stemsDown ? 42 : -42);
    const lastBeamY = getNoteY(last.staffStep) + (stemsDown ? 42 : -42);

    return (
      <line
        key={groupId}
        className="staff-reading-beam"
        x1={firstX}
        x2={lastX}
        y1={firstBeamY}
        y2={lastBeamY}
      />
    );
  });
}

function AnimatedNoteHuntNote({
  note,
  boundaryX,
  boundaryNormalizedX,
  onMiss,
}: {
  note: NoteHuntNote;
  boundaryX: number;
  boundaryNormalizedX: number;
  onMiss: (noteId: string) => void;
}) {
  const startX =
    STAFF_LEFT + NOTE_HUNT_START_NORMALIZED_X * STAFF_WIDTH;
  const style: AnimatedNoteStyle = {
    "--staff-note-travel-x": `${boundaryX - startX}px`,
    animationDuration: `${getNoteTravelDurationMs(boundaryNormalizedX)}ms`,
  };

  return (
    <g key={note.id} transform={`translate(${startX} 0)`}>
      <g
        className="staff-reading-scrolling-note"
        style={style}
        onAnimationEnd={() => onMiss(note.id)}
        data-note-id={note.id}
      >
        <StaffNoteGlyph note={note} x={0} />
      </g>
    </g>
  );
}

function RhythmLookaheadNotes({
  notes,
  timeline,
  firstUnresolvedIndex,
  activeNoteId,
  hitZoneNormalizedX,
}: {
  notes: readonly NoteHuntNote[];
  timeline: readonly RhythmTimelineEntry[];
  firstUnresolvedIndex: number;
  activeNoteId: string | null;
  hitZoneNormalizedX: number;
}) {
  const [currentTime, setCurrentTime] = useState(() => performance.now());

  useEffect(() => {
    let frameId = 0;

    const updateVisualClock = (frameTime: number) => {
      setCurrentTime(frameTime);
      frameId = window.requestAnimationFrame(updateVisualClock);
    };

    setCurrentTime(performance.now());
    frameId = window.requestAnimationFrame(updateVisualClock);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  const visibleNotes = getVisibleRhythmNotes({
    notes,
    timeline,
    firstUnresolvedIndex,
    activeNoteId,
    currentTime,
    hitZoneNormalizedX,
  });

  return visibleNotes.map((visualNote) => (
    <g
      key={visualNote.note.id}
      className={`staff-reading-rhythm-visual-note ${
        visualNote.isActive ? "is-active" : "is-upcoming"
      }`}
      data-note-id={visualNote.note.id}
      data-visual-role={visualNote.isActive ? "active" : "upcoming"}
    >
      <StaffNoteGlyph
        note={visualNote.note}
        x={STAFF_LEFT + visualNote.normalizedX * STAFF_WIDTH}
      />
    </g>
  ));
}

type TrebleStaffProps = {
  mode: StaffReadingMode;
  playBoundary: PlayBoundarySettings;
  gameplay?: {
    activeNote: NoteHuntNote | null;
    notes: readonly NoteHuntNote[];
    rhythmTimeline: readonly RhythmTimelineEntry[];
    activeIndex: number;
    onMiss: (noteId: string) => void;
  };
  bpm?: number;
  metronomeEnabled?: boolean;
};

export function TrebleStaff({
  mode,
  playBoundary,
  gameplay,
  bpm = 100,
  metronomeEnabled = false,
}: TrebleStaffProps) {
  const notes = DEMO_NOTES[mode];
  const presentation = MODE_PRESENTATION[mode];
  const boundaryX = STAFF_LEFT + playBoundary.normalizedX * STAFF_WIDTH;
  const rhythmEntryX =
    STAFF_LEFT + RHYTHM_ENTRY_NORMALIZED_X * STAFF_WIDTH;
  const isRhythm = mode === "rhythm-challenge";
  const isLive = gameplay !== undefined;
  const scoreHeight = isLive ? 360 : 244;
  const boundaryBottomY = isLive ? 332 : 211;
  const beatLabels = ["1", "&", "2", "&", "3", "&", "4", "&"];

  return (
    <section
      className="staff-reading-staff-card"
      aria-labelledby="notation-preview-title"
    >
      <div className="staff-reading-panel-heading">
        <div>
          <p className="staff-reading-eyebrow">
            {isLive ? `Live ${presentation.label}` : "Notation preview"}
          </p>
          <h2 id="notation-preview-title">Treble Staff</h2>
        </div>
        {isRhythm ? (
          <div className="staff-reading-tempo" aria-label="Rhythm tempo">
            <span aria-hidden="true">♩</span>
            <strong>{bpm}</strong>
            <small>
              BPM · 4/4{metronomeEnabled ? " · click on" : ""}
            </small>
          </div>
        ) : (
          <p className="staff-reading-timing-free">
            Pitch only · play before the line
          </p>
        )}
      </div>

      <p className="staff-reading-instruction">{presentation.instruction}</p>

      <div
        className={`staff-reading-score${
          isLive ? " is-live" : ""
        }`}
      >
        <svg
          viewBox={`0 0 1000 ${scoreHeight}`}
          role="img"
          aria-label={
            isLive
              ? `Live ${presentation.label} treble staff`
              : `${presentation.label} static treble staff demonstration`
          }
          preserveAspectRatio="xMidYMid meet"
        >
          <rect
            className="staff-reading-score-paper"
            x="0"
            y="0"
            width="1000"
            height={scoreHeight}
            rx="12"
          />

          {isRhythm
            ? (
                <>
                  {beatLabels.map((label, index) => {
                    const x =
                      rhythmEntryX +
                      ((index + 1) / (beatLabels.length + 1)) *
                        (boundaryX - rhythmEntryX);
                    return (
                      <g key={`${label}-${index}`}>
                        <line
                          className={`staff-reading-beat-line${
                            index % 2 === 0 ? " is-major" : " is-subdivision"
                          }${index === 0 ? " is-measure" : ""}`}
                          x1={x}
                          x2={x}
                          y1="28"
                          y2="211"
                        />
                        <text
                          className="staff-reading-beat-label"
                          x={x}
                          y="230"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}
                  <line
                    className="staff-reading-beat-line is-measure"
                    x1={boundaryX}
                    x2={boundaryX}
                    y1="28"
                    y2="211"
                  />
                </>
              )
            : null}

          {Array.from({ length: 5 }, (_, index) => (
            <line
              key={index}
              className="staff-reading-staff-line"
              x1={STAFF_LEFT - 14}
              x2={STAFF_LEFT + STAFF_WIDTH}
              y1={STAFF_BOTTOM_Y - index * LINE_GAP}
              y2={STAFF_BOTTOM_Y - index * LINE_GAP}
            />
          ))}

          <text className="staff-reading-clef" x="48" y="172" aria-hidden="true">
            𝄞
          </text>

          {!isLive
            ? notes.map((note) => (
                <StaffNoteGlyph key={note.id} note={note} x={getNoteX(note)} />
              ))
            : null}
          {!isLive ? <BeamGroups notes={notes} /> : null}
          {gameplay?.activeNote && !isRhythm ? (
            <AnimatedNoteHuntNote
              note={gameplay.activeNote}
              boundaryX={boundaryX}
              boundaryNormalizedX={playBoundary.normalizedX}
              onMiss={gameplay.onMiss}
            />
          ) : null}
          {isRhythm && gameplay && gameplay.rhythmTimeline.length > 0 ? (
            <RhythmLookaheadNotes
              notes={gameplay.notes}
              timeline={gameplay.rhythmTimeline}
              firstUnresolvedIndex={gameplay.activeIndex}
              activeNoteId={gameplay.activeNote?.id ?? null}
              hitZoneNormalizedX={playBoundary.normalizedX}
            />
          ) : null}

          {isRhythm ? (
            <g>
              <rect
                className="staff-reading-hit-zone"
                x={boundaryX - 13}
                y="20"
                width="26"
                height="191"
                rx="10"
              />
              <line
                className="staff-reading-boundary-core"
                x1={boundaryX}
                x2={boundaryX}
                y1="20"
                y2={boundaryBottomY}
              />
              <text
                className="staff-reading-boundary-label"
                x={boundaryX}
                y="15"
              >
                Hit Zone
              </text>
            </g>
          ) : (
            <g>
              <line
                className="staff-reading-capture-line"
                x1={boundaryX}
                x2={boundaryX}
                y1="20"
                y2={boundaryBottomY}
              />
              <text
                className="staff-reading-boundary-label"
                x={boundaryX}
                y="15"
              >
                Capture Line
              </text>
            </g>
          )}
        </svg>
      </div>
    </section>
  );
}
