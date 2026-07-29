import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialNoteHuntGameState } from "../noteHuntGame";
import { NoteHuntResults } from "./NoteHuntResults";

describe("NoteHuntResults", () => {
  it("shows the complete run summary and both follow-up actions", () => {
    const onPlayAgain = vi.fn();
    const onReturnToSettings = vi.fn();
    render(
      <NoteHuntResults
        game={{
          ...createInitialNoteHuntGameState(),
          phase: "results",
          notes: Array.from({ length: 8 }, (_, index) => ({
            id: `note-${index}`,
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
          })),
          score: 575,
          hits: 5,
          misses: 3,
          wrongAttempts: 2,
          bestCombo: 4,
          runStartedAt: 1000,
          finishedAt: 66000,
        }}
        onPlayAgain={onPlayAgain}
        onReturnToSettings={onReturnToSettings}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Note Hunt Results" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Notes hit").nextElementSibling).toHaveTextContent(
      "5",
    );
    expect(screen.getByText("Misses").nextElementSibling).toHaveTextContent(
      "3",
    );
    expect(screen.getByText("Best combo").nextElementSibling).toHaveTextContent(
      "4",
    );
    expect(screen.getByText("Elapsed time").nextElementSibling).toHaveTextContent(
      "1:05",
    );

    fireEvent.click(screen.getByRole("button", { name: "Play Again" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Return to Settings" }),
    );
    expect(onPlayAgain).toHaveBeenCalledOnce();
    expect(onReturnToSettings).toHaveBeenCalledOnce();
  });

  it("shows every required Rhythm Challenge result category", () => {
    render(
      <NoteHuntResults
        game={{
          ...createInitialNoteHuntGameState(),
          mode: "rhythm-challenge",
          phase: "results",
          notes: [],
          score: 610,
          misses: 2,
          bestCombo: 3,
          rhythmTiming: {
            perfect: 2,
            good: 1,
            early: 1,
            late: 1,
          },
        }}
        onPlayAgain={vi.fn()}
        onReturnToSettings={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Rhythm Challenge Results" }),
    ).toBeInTheDocument();
    for (const [label, value] of [
      ["Perfect", "2"],
      ["Good", "1"],
      ["Early", "1"],
      ["Late", "1"],
      ["Misses", "2"],
      ["Best combo", "3"],
    ]) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent(
        value,
      );
    }
    expect(
      screen.getByRole("button", { name: "Play Again" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Return to Settings" }),
    ).toBeInTheDocument();
  });
});
