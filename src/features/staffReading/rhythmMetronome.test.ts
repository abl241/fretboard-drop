import { afterEach, describe, expect, it, vi } from "vitest";
import {
  prepareRhythmMetronome,
  resetRhythmMetronomeForTests,
  startRhythmMetronome,
  stopRhythmMetronome,
} from "./rhythmMetronome";

let clickCount = 0;
const originalAudioContext = Object.getOwnPropertyDescriptor(
  window,
  "AudioContext",
);

class FakeAudioContext {
  state: AudioContextState = "running";
  currentTime = 0;
  destination = {};

  createOscillator() {
    return {
      type: "sine",
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: () => {
        clickCount += 1;
      },
      stop: vi.fn(),
    };
  }

  createGain() {
    return {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
  }

  resume() {
    return Promise.resolve();
  }

  close() {
    this.state = "closed";
    return Promise.resolve();
  }
}

afterEach(async () => {
  await resetRhythmMetronomeForTests();
  vi.useRealTimers();
  clickCount = 0;

  if (originalAudioContext) {
    Object.defineProperty(window, "AudioContext", originalAudioContext);
  } else {
    Reflect.deleteProperty(window, "AudioContext");
  }
});

describe("Rhythm metronome lifecycle", () => {
  it("ticks at the configured BPM and cancels every future tick on stop", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "performance"],
    });
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      value: FakeAudioContext as unknown as typeof AudioContext,
    });

    expect(await prepareRhythmMetronome()).toBe(true);
    startRhythmMetronome(120);
    expect(clickCount).toBe(1);

    vi.advanceTimersByTime(1000);
    expect(clickCount).toBe(3);

    stopRhythmMetronome();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(clickCount).toBe(3);
  });

  it("restarts from beat one without retaining the previous timer", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "performance"],
    });
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      value: FakeAudioContext as unknown as typeof AudioContext,
    });

    await prepareRhythmMetronome();
    startRhythmMetronome(60);
    vi.advanceTimersByTime(500);
    startRhythmMetronome(120);

    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(clickCount).toBe(4);
  });

  it("anchors future clicks to runStartedAt instead of callback start time", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "performance"],
    });
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      value: FakeAudioContext as unknown as typeof AudioContext,
    });

    await prepareRhythmMetronome();
    const runStartedAt = performance.now() - 200;
    startRhythmMetronome(120, runStartedAt);
    expect(clickCount).toBe(1);

    vi.advanceTimersByTime(200);
    expect(clickCount).toBe(1);
    vi.advanceTimersByTime(200);
    expect(clickCount).toBe(2);
  });
});
