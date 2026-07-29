import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StaffReadingPage } from "./StaffReadingPage";

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("StaffReadingPage", () => {
  it("offers a playable Note Hunt setup with no duplicate fretboard boundary", () => {
    const { container } = render(<StaffReadingPage onBack={vi.fn()} />);

    expect(
      screen.getByRole("heading", { name: "Staff Reading" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Note Hunt static treble staff demonstration",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start Practice" }),
    ).toBeEnabled();
    expect(container.querySelector(".staff-reading-neck-boundary")).toBeNull();
  });

  it("counts down and activates the interactive fretboard", () => {
    vi.useFakeTimers();
    render(<StaffReadingPage onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    expect(screen.getByText("Get ready").parentElement).toHaveTextContent(
      "Get ready3",
    );

    for (let second = 0; second < 3; second += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(
      screen.getByRole("img", { name: "Live Note Hunt treble staff" }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Interactive six-string fretboard"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /Play .* string at fret/ }).some(
        (button) => !button.hasAttribute("disabled"),
      ),
    ).toBe(true);
    expect(screen.queryByText("Get ready")).not.toBeInTheDocument();
  });

  it("offers Rhythm settings and starts after the 3, 2, 1, Play countdown", () => {
    vi.useFakeTimers();
    render(<StaffReadingPage onBack={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Current mode"), {
      target: { value: "rhythm-challenge" },
    });

    expect(
      screen.getByRole("img", {
        name: "Rhythm Challenge static treble staff demonstration",
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Rhythm tempo")).toBeInTheDocument();
    expect(screen.getByLabelText("Tempo")).toHaveValue("100");
    expect(
      screen.getByRole("button", { name: "Start Rhythm Challenge" }),
    ).toBeEnabled();

    fireEvent.click(
      screen.getByRole("button", { name: "Start Rhythm Challenge" }),
    );
    expect(screen.getByText("Get ready").parentElement).toHaveTextContent(
      "Get ready3",
    );

    for (let second = 0; second < 3; second += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }
    expect(screen.getByText("Get ready").parentElement).toHaveTextContent(
      "Get readyPlay",
    );

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(
      screen.getByRole("img", {
        name: "Live Rhythm Challenge treble staff",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Get ready")).not.toBeInTheDocument();
  });

  it("restores persisted Rhythm tempo and switches", () => {
    const firstRender = render(<StaffReadingPage onBack={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Current mode"), {
      target: { value: "rhythm-challenge" },
    });
    fireEvent.change(screen.getByLabelText("Tempo"), {
      target: { value: "132" },
    });
    fireEvent.click(screen.getByLabelText("Metronome"));
    fireEvent.click(screen.getByLabelText("Timing feedback"));
    firstRender.unmount();

    render(<StaffReadingPage onBack={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Current mode"), {
      target: { value: "rhythm-challenge" },
    });

    expect(screen.getByLabelText("Tempo")).toHaveValue("132");
    expect(screen.getByLabelText("Metronome")).toBeChecked();
    expect(screen.getByLabelText("Timing feedback")).not.toBeChecked();
  });

  it("cleans countdown, run, miss, and metronome timers on unmount", () => {
    vi.useFakeTimers();
    const view = render(<StaffReadingPage onBack={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Current mode"), {
      target: { value: "rhythm-challenge" },
    });
    fireEvent.click(screen.getByLabelText("Metronome"));
    fireEvent.click(
      screen.getByRole("button", { name: "Start Rhythm Challenge" }),
    );

    for (let second = 0; second < 4; second += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("advances all 12 animation misses through wave pauses and supports Play Again", () => {
    vi.useFakeTimers();
    const { container } = render(<StaffReadingPage onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Start Practice" }));
    for (let second = 0; second < 3; second += 1) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    for (let noteIndex = 0; noteIndex < 12; noteIndex += 1) {
      const scrollingNote = container.querySelector("[data-note-id]");
      expect(scrollingNote, `active note ${noteIndex + 1}`).not.toBeNull();
      fireEvent.animationEnd(scrollingNote as Element);

      if (noteIndex === 3) {
        expect(
          screen.getByText(/Wave 1 complete\. Wave 2 incoming/),
        ).toBeInTheDocument();
      }

      if (noteIndex < 11) {
        act(() => {
          vi.advanceTimersByTime(1000);
        });
      }
    }

    expect(
      screen.getByRole("heading", { name: "Note Hunt Results" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Misses").nextElementSibling).toHaveTextContent(
      "12",
    );

    fireEvent.click(screen.getByRole("button", { name: "Play Again" }));
    expect(screen.getByText("Get ready").parentElement).toHaveTextContent(
      "Get ready3",
    );
  });

});
