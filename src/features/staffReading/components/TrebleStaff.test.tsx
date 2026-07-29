import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NoteHuntNote } from "../noteHuntModel";
import { TrebleStaff } from "./TrebleStaff";

const NOTE: NoteHuntNote = {
  id: "note-hunt-renderer-regression",
  midi: 40,
  pitchClass: 4,
  noteName: "E2",
  octave: 2,
  staffStep: -16,
  accidentalGlyph: null,
  duration: "quarter",
  sourceStringId: "low-e",
  sourceFret: 0,
  acceptedPositions: [{ stringId: "low-e", fret: 0 }],
};

describe("TrebleStaff Note Hunt renderer", () => {
  it("keeps one active note moving right-to-left from the original start", () => {
    const onMiss = vi.fn();
    const { container } = render(
      <TrebleStaff
        mode="note-hunt"
        playBoundary={{ normalizedX: 0.5, snapToFret: false }}
        gameplay={{
          activeNote: NOTE,
          notes: [NOTE],
          rhythmTimeline: [],
          activeIndex: 0,
          onMiss,
        }}
      />,
    );

    const renderedNotes = container.querySelectorAll("[data-note-id]");
    expect(renderedNotes).toHaveLength(1);

    const scrollingNote = renderedNotes[0] as SVGElement;
    expect(
      scrollingNote.parentElement?.getAttribute("transform"),
    ).toMatch(/^translate\(925/);
    expect(
      scrollingNote.style.getPropertyValue("--staff-note-travel-x"),
    ).toMatch(/^-/);

    fireEvent.animationEnd(scrollingNote);
    expect(onMiss).toHaveBeenCalledWith(NOTE.id);
  });
});
