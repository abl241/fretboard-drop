# Fretboard Drop

A fast arcade game for learning the notes on a guitar neck. A note name drops toward a hit line and you tap the matching fret before it lands. Runs last sixty seconds, and the game keeps track of which positions you're slow on or keep missing, then brings those back more often.

It started as one practice mode inside GuitarRise, a larger guitar training app, and was split out into its own React app. It runs on the web and on iOS through Capacitor.

**Play it:** [fretboard-drop-tau.vercel.app](https://fretboard-drop-tau.vercel.app/)

![Fretboard Drop home screen](docs/screenshots/home.png)

## What's in it

**Fretboard Drop** is the core game. You can play a Timed Trial (60 seconds, scored out of 1000) or Survival (three lives, with a pace that speeds up as your streak grows). Pick which strings and notes to drill and choose from three pick speeds.

**Guided Learning** is a 13-step path for beginners. It introduces A, then B and C with on-screen hints, then without them, and works up to all seven natural notes on a string. Each step unlocks when you clear its accuracy threshold.

**Name the Note** is the reverse drill. A position lights up on the neck and you name the note before a ring timer runs out.

**Staff Reading** shows treble-clef notation and asks you to play it in a chosen fret position. It has two modes: Note Hunt, which is untimed, and Rhythm Challenge, which plays notes against a metronome with a scrolling staff.

**Your Fretboard** is a stats view. It draws a heatmap of every string and fret you've been tested on, and has a 3D neck view and a "practice weakest" button that builds a focused run from your worst positions.

## How it adapts to the player

Every answer is recorded against the exact string and fret that was asked, not just the note name. Missing C on the B string is tracked apart from missing C on the A string, because guitarists really do learn those positions separately.

For each position the game keeps:

- correct hits, misses and wrong taps, with wrong taps split into "one fret off on the same string" and everything else
- how quickly you answered, measured as how far the pick had travelled when you hit it
- streaks and when you last saw the position
- which wrong note you played instead (for example, "usually mistaken for B")

Those numbers roll up into a per-position fluency score from 0 to 100. It weights accuracy at 40%, speed at 30%, consistency at 20% and error rate at 10%. A confidence level stops a single lucky hit from marking a position as learned.

The fluency score feeds back into play in three places:

1. **Next-note selection.** When a normal run starts, each eligible position gets a weight based on how much work it needs. Weak positions are drawn more often. Strong positions you haven't seen in a few days get a small review bonus, and anything you missed last time gets a bump. One pick in five is uniform random, so the game keeps checking positions it thinks you already know. The code is in [`adaptiveTargeting.ts`](src/features/fretboardDrop/adaptiveTargeting.ts).
2. **Results screen.** After a run, the three positions that cost you the most are listed with your accuracy on each and the note you most often confused them with. One button starts a run built only from those three.
3. **Focus Practice.** From the stats view you can drill your weakest set at any time.

Name the Note writes into the same per-position record, so practice in one mode shapes what the other one asks.

## Architecture

```
src/
  lib/                       fretboard math: tuning, note lookup, target generation
  features/fretboardDrop/
    dropGameUtils.ts         game reducer helpers, spawning, timing (no React)
    adaptiveTargeting.ts     need weights, weighted sampling, weak-spot ranking
    dropCellProgress.ts      per-position learner model and localStorage repository
    dropCellFluency.ts       0–100 fluency score and evidence levels
    dropFluencyScore.ts      0–1000 run score
    survivalDifficulty.ts    Survival pacing curve
    guided/                  13-step lesson definitions, progression, runner
    nameTheNote/             reverse-drill game
    *.tsx                    React screens
  features/staffReading/     notation rendering, Note Hunt, Rhythm Challenge timing engine
```

The game rules, scoring, timing and learner model are plain TypeScript functions that don't import React or touch the DOM. The React layer dispatches actions into a reducer and draws the result. That split keeps the logic testable and leaves room to move to a native renderer without rewriting the game.

Progress is saved to `localStorage`, with writes batched so a fast run doesn't hit storage on every tap. Stored records are sanitised on read and keyed by version, so a change to the schema can't break an existing player's history.

Product analytics (`dropAnalytics.ts`) are optional and separate from the learner model. They log run events to the console in development and send them to PostHog when keys are set.

## Tests

There are around 380 Vitest tests. They cover the reducer, fluency scoring, adaptive sampling (including a statistical check that weak positions are drawn more often), Guided progression, Staff Reading timing, and the main screens rendered with Testing Library.

```bash
pnpm test
```

## Running it

Requires Node 22+ and pnpm.

```bash
pnpm install
pnpm dev          # http://localhost:5174
```

| Script | What it does |
| --- | --- |
| `pnpm dev` | Vite dev server |
| `pnpm build` | Production web build |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Full test suite |
| `pnpm build:mobile` | Web build plus `cap sync` for iOS |
| `pnpm ios:open` | Open the Xcode project |

To see the developer HUD (pacing tiers, Guided step launcher), add `?debug` to the URL in a dev build.

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, Capacitor 8 (iOS), Vitest with Testing Library.

Design notes and the roadmap are in [`docs/`](docs/).
