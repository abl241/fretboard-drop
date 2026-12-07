# Staff Reading Mode Plan

## Purpose

Build a staff-reading game mode that helps guitarists translate standard notation into playable notes on the guitar fretboard.

The central interaction is:

1. A note appears on a treble-clef staff.
2. The note moves horizontally from right to left while remaining on its correct staff line or space.
3. The player identifies the note and plays the corresponding guitar pitch.
4. The game validates the played note according to the selected practice rules.
5. Correct notes disappear with immediate feedback.

The experience should feel like a real game, not a static flashcard drill.

---

## Product Goals

- Make staff reading for guitar feel active, visual, and replayable.
- Connect written notation directly to fretboard location.
- Support beginners and advanced guitarists without forcing a locked difficulty ladder.
- Let users choose exactly what they want to practice before each run.
- Keep the first minute immediately understandable and visually exciting.
- Preserve a simple architecture that can expand later without a large rewrite.

---

## Core Design Principles

### Tufte

- Keep the staff, note, play boundary, and fretboard as the dominant information.
- Avoid decorative elements that compete with the musical task.
- Show only feedback that changes the player's next action.

### Krug

- Make the objective obvious before the first note appears.
- Make Note Hunt and Rhythm Challenge visually and behaviorally distinct.
- Avoid requiring users to remember hidden rules.

### Jobs

- The experience should feel polished, focused, and musical.
- Correct-note feedback should feel satisfying without becoming distracting.
- The first interaction should feel magical enough to invite another run.

### Pike and Thompson

- Prefer one clear shared scrolling engine with mode-specific rules.
- Keep rendering, note generation, validation, timing, and persistence separate.
- Avoid premature abstraction and speculative systems.
- Do not overcomplicate.

---

## Saved Wireframe

Save the approved visual concept in the repository as:

`docs/wireframes/Staff Reading Wireframe.png`

The implementation should use the wireframe as a visual reference, not as a pixel-perfect requirement.

The current concept includes:

- Note Hunt in green
- Rhythm Challenge in purple
- Large fretboard occupying about half of the gameplay area
- Horizontal notation movement
- Capture Line or Hit Zone aligned near the seventh fret
- Play-line position control
- Position and string settings
- Staff Reading selected in the main navigation

---

# Core Modes

## 1. Note Hunt

### Goal

Play the correct note at any time before it reaches the Capture Line.

### Core rule

Timing does not matter. Pitch recognition and fretboard location are the only scored skills.

### Interaction

- Notes move from right to left.
- The player may play the correct note immediately after it appears.
- A correct response removes the note.
- A note that reaches the Capture Line before being played is missed.

### Visual language

- Green theme
- Thin, bright Capture Line
- No beat grid
- No metronome pulse
- No early or late timing feedback
- Objective copy:

> Play the correct note before it reaches the Capture Line.

### Primary skills

- Note recognition
- Fretboard mapping
- Speed
- Accuracy

---

## 2. Rhythm Challenge

### Goal

Play the correct note exactly when it reaches the Hit Zone.

### Core rule

Both pitch and timing matter.

### Interaction

- Notes move from right to left according to tempo.
- The player must wait until the note reaches the Hit Zone.
- Playing too early, too late, or with the wrong pitch should produce different feedback.
- Rhythmic spacing must accurately reflect the written durations.

### Visual language

- Purple theme
- Wider glowing Hit Zone
- Visible beat grid
- Metronome and tempo display
- Beat count such as `1 & 2 & 3 & 4 &`
- Clear early, perfect, and late feedback
- Objective copy:

> Play the note exactly when it reaches the Hit Zone.

### Primary skills

- Note recognition
- Rhythm reading
- Timing
- Coordination

---

# Critical Distinction Between Modes

The user should be able to identify the active mode from across the room.

| Feature | Note Hunt | Rhythm Challenge |
|---|---|---|
| Primary color | Green | Purple |
| Boundary | Thin Capture Line | Wide glowing Hit Zone |
| Correct timing | Any time before line | Only at the beat |
| Beat grid | Hidden | Visible |
| Metronome | Hidden | Visible |
| Early response | Accepted if pitch is correct | Marked early |
| Main instruction | Find and play | Wait and play on time |

Do not rely only on labels or instructional text. The gameplay area itself must communicate the rule.

---

# Staff and Motion

## Direction

Notes move from right to left.

The left-to-right order of notes on the staff must still represent normal reading order. The notation strip moves as if printed music is traveling toward a fixed play boundary.

## Vertical placement

Notes must remain fixed on the correct treble-clef staff line, space, or ledger line while moving.

Notes must never fall vertically toward the fretboard.

## Scrolling behavior

- Smooth horizontal movement
- Stable frame rate
- No sudden repositioning
- Staff and fretboard remain stationary
- Notes are removed cleanly after a correct response or miss

---

# Play Boundary Position

## Default

Align the Capture Line or Hit Zone visually near the seventh fret.

This gives the staff-reading action a natural central focal point rather than pushing it to the far right edge.

## User adjustment

Allow the user to move the boundary left or right before starting.

Recommended simple implementation:

- Store one normalized horizontal position, for example from `0.35` to `0.85`
- Default near `0.65`
- Provide either:
  - a simple slider, or
  - direct dragging of the line in the setup preview
- Optional `Snap to fret` behavior
- Persist the preference locally

## Architecture requirement

The boundary position must be a configuration value used by both rendering and hit detection.

Do not hard-code separate coordinates throughout the codebase.

A conceptual configuration could be:

```ts
type PlayBoundarySettings = {
  normalizedX: number
  snapToFret: boolean
}
```

Changing the boundary later should require a settings adjustment, not a major code rewrite.

---

# Fretboard

## Visual priority

The fretboard should occupy approximately half of the gameplay screen height.

The player should feel that this is a guitar-reading game, not a generic notation quiz.

## Display behavior

The fretboard may show:

- String names
- Fret numbers
- Position boundaries
- Selected strings
- Correct-note feedback
- Optional exact-string guidance

Avoid revealing the correct fret before the player responds unless the chosen practice mode explicitly permits assistance.

---

# Practice Configuration

Users should choose their practice scope before starting. Do not force advanced users to unlock content.

## Practice mode

- Note Hunt
- Rhythm Challenge

## String behavior

### Exact String

The played note must match both the required pitch and required string.

Use when the player wants strict position or string-specific reading practice.

### Any Allowed String

The same written pitch may be played on any selected string where that exact octave exists.

Do not include a preferred-string mode for the initial version.

## String selection

Allow:

- All strings
- Individual strings
- Multiple selected strings
- Custom selection

Display strings consistently as:

`E A D G B e`

## Position mode

Keep Position Mode.

A guitar position is the area of the neck where the fretting hand remains during a phrase. It helps guitarists read notes without unnecessary hand movement.

Suggested initial presets:

- First Position: frets 0 to 4
- Second Position: frets 2 to 6
- Third Position: frets 3 to 7
- Fifth Position: frets 5 to 9
- Seventh Position: frets 7 to 11
- Custom Range

The exact fret ranges should be configurable rather than duplicated throughout the UI and game logic.

## Note selection

Allow the player to choose:

- All eligible notes
- Natural notes only
- Selected note names
- Optional accidentals
- Custom note set

## Octave selection

Allow one or more octaves where appropriate.

Use scientific pitch notation internally, for example:

- C3
- A3
- E4

The same note name in a different octave must not count as correct when exact octave is enabled.

## Note duration

For Note Hunt, duration may control visual note type or note density without changing scoring timing.

For Rhythm Challenge, duration affects rhythmic spacing and expected onset.

Initial choices may include:

- Quarter notes
- Eighth notes
- Half notes
- Mixed

---

# Suggested Setup Workflow

## Screen 1: Choose Staff Reading Mode

Show two large, visually distinct choices:

### Note Hunt

> Read the note and play it any time before it reaches the Capture Line.

### Rhythm Challenge

> Read the note and play it exactly when it reaches the Hit Zone.

The selected mode determines which settings appear next.

## Screen 2: Choose Practice Scope

Configure:

- Position
- Strings
- Exact String or Any Allowed String
- Notes
- Octave
- Accidentals
- Rhythm settings when applicable

Show a compact summary such as:

`C major • First Position • Strings E A D • Octave 3`

## Screen 3: Adjust Play Boundary

Show a small live preview.

- Default boundary near seventh fret
- Drag or use slider
- Optional Snap to fret
- Reset to default

## Screen 4: Start Run

Before the first note:

- Show the mode objective
- Provide a short count-in for Rhythm Challenge
- Begin immediately for Note Hunt, or use a brief visual countdown if needed

## Screen 5: Gameplay

Keep only the essential information visible:

- Staff
- Moving notes
- Capture Line or Hit Zone
- Large fretboard
- Current score
- Accuracy
- Streak
- Pause
- Brief feedback

## Screen 6: Results

Initial results should remain simple:

- Correct notes
- Missed notes
- Accuracy
- Average response time for Note Hunt
- Timing accuracy for Rhythm Challenge
- Best streak
- Play Again
- Change Settings

Do not add leaderboards, rewards, daily challenges, or multiplayer until the core mode proves replayable.

---

# Wave Structure

Wave-based play is preferred over a completely uninterrupted stream.

## Suggested behavior

- A wave contains a defined number of notes.
- The player clears the current wave.
- A brief completion moment appears.
- The next wave begins after a short pause.

## Benefits

- Creates natural accomplishment points
- Prevents cognitive overload
- Makes sessions easier to understand
- Supports future adaptive note selection without forced level progression

## Important rule

Waves do not imply locked difficulty levels.

The user chooses the practice scope. Waves only structure the run.

---

# Melody Mode

Melody Mode is a strong later expansion.

## Goal

Play real melodic phrases rather than isolated generated notes.

## Initial content

Prefer:

- Public-domain melodies
- Original exercises
- Short etudes
- Scale fragments
- Teacher-authored examples

Avoid copyrighted commercial songs unless licensing is resolved.

## Behavior

Melody Mode may eventually support:

- Note-by-note practice without timing
- Timed performance
- Looping difficult measures
- Tempo control
- Phrase restart

Do not build Melody Mode until Note Hunt and Rhythm Challenge share a stable scrolling and validation foundation.

---

# Later Modes

Potential later modes:

- Interval Mode
- Scale Mode
- Melody Mode
- Position-focused exercises

Deferred until core value is established:

- Chord Mode
- Jazz chord or shell-voicing mode
- Daily Challenge
- Multiplayer
- Global leaderboards
- Unlock-based progression

Chord-entry validation is technically more complex because it requires reliable simultaneous multi-note detection. Do not include it in the initial architecture unless it becomes a confirmed requirement.

---

# Technical Architecture

## Recommended separation

### Music model

Responsible for:

- Pitch
- Octave
- Staff placement
- Duration
- Accidental
- String and fret possibilities

### Note generation

Responsible for:

- Applying selected strings
- Applying position range
- Applying note set
- Applying octave range
- Avoiding impossible combinations
- Creating waves or musical sequences

### Timeline and scrolling

Responsible for:

- Horizontal note position
- Speed
- Tempo synchronization
- Boundary crossing
- Beat-grid alignment

### Input adapter

Responsible for converting guitar input into normalized note events.

Possible future input sources:

- Microphone pitch detection
- MIDI
- On-screen fretboard
- Keyboard testing controls

Game logic should not depend directly on one input source.

### Validation

Responsible for:

- Pitch match
- Octave match
- Exact-string match
- Allowed-string match
- Timing window
- Early, perfect, late, wrong, and missed results

### Rendering

Responsible only for visual presentation:

- Staff
- Notes
- Ledger lines
- Fretboard
- Boundary
- Feedback
- Statistics

### Persistence

Use local storage initially for:

- Last-used settings
- Play-boundary position
- Personal bests
- Basic session history if needed

No backend, account system, or global leaderboard is required for the first version.

---

# Suggested Shared Types

```ts
type StaffReadingMode = "note-hunt" | "rhythm-challenge"

type StringRule = "exact-string" | "any-allowed-string"

type GuitarStringId = "low-e" | "a" | "d" | "g" | "b" | "high-e"

type PositionPreset =
  | "first"
  | "second"
  | "third"
  | "fifth"
  | "seventh"
  | "custom"

type PracticeSettings = {
  mode: StaffReadingMode
  stringRule: StringRule
  selectedStrings: GuitarStringId[]
  positionPreset: PositionPreset
  fretStart: number
  fretEnd: number
  allowedPitchClasses: string[]
  allowedOctaves: number[]
  allowAccidentals: boolean
  noteDurations: string[]
  playBoundary: PlayBoundarySettings
}

type GuitarInputEvent = {
  pitch: string
  octave: number
  stringId?: GuitarStringId
  timestampMs: number
}

type NoteJudgment =
  | "correct"
  | "perfect"
  | "early"
  | "late"
  | "wrong-pitch"
  | "wrong-string"
  | "missed"
```

These are conceptual. Adapt them to the existing project conventions and avoid duplicating types already present.

---

# Implementation Roadmap

## Phase 0: Repository documentation

- Add this file to the repository.
- Save the approved wireframe in `docs/wireframes/`.
- Reference the wireframe from the main project roadmap or feature index.
- Record unresolved decisions in the project's existing open-items document.

## Phase 1: Static shell

Build the non-interactive layout:

- Staff Reading route or mode entry
- Mode selection
- Practice settings
- Staff
- Large fretboard
- Capture Line and Hit Zone
- Play-boundary control
- Responsive large-screen layout

No scoring or audio detection yet.

## Phase 2: Note Hunt core loop

Implement:

- Right-to-left notes
- Correct staff placement
- User-selected note scope
- Exact String and Any Allowed String rules
- Position filtering
- Correct-note removal
- Miss at Capture Line
- Basic score, accuracy, and streak
- Wave completion
- Results and Play Again

## Phase 3: Play-boundary flexibility

Implement:

- Boundary default near seventh fret
- Drag or slider adjustment
- Normalized position
- Optional fret snapping
- Local persistence
- Shared usage by rendering and validation

This should remain a small configuration feature, not a separate game system.

## Phase 4: Rhythm Challenge

Add:

- Tempo
- Count-in
- Beat grid
- Rhythmic durations
- Wide Hit Zone
- Timing windows
- Early, perfect, and late judgments
- Rhythm-specific scoring
- Strong purple visual identity

Reuse shared staff, fretboard, note model, and scrolling code where practical.

## Phase 5: Input integration

Connect the production guitar-input method.

Before this phase, support a simple testing input such as:

- Keyboard shortcuts
- Clickable fretboard
- Development-only pitch trigger

Keep the input adapter isolated so microphone or MIDI support can be replaced later.

## Phase 6: Polish and replay testing

Improve:

- Animation
- Sound feedback
- Note-clearing effect
- Miss feedback
- Pause and restart
- Responsive behavior
- Performance
- Accessibility
- First-run instructions

Measure whether users voluntarily play another run.

## Phase 7: Melody Mode evaluation

Only after the two core modes are working well:

- Add a small set of original or public-domain melodies.
- Reuse the same timeline and validation systems.
- Test whether musical phrases improve retention and replay.

---

# MVP Scope

The first useful release should include:

- Note Hunt
- Rhythm Challenge
- Treble clef
- Horizontal right-to-left note movement
- Large fretboard
- Position Mode
- Exact String
- Any Allowed String
- Selected strings
- Fret range
- Note and octave settings
- Adjustable play boundary
- Wave structure
- Basic scoring
- Results
- Local persistence of settings

Do not include in the MVP:

- Chord recognition
- Jazz chord mode
- Multiplayer
- Global leaderboard
- Backend
- Authentication
- Daily challenge
- Locked progression
- Commercial-song licensing
- Large curriculum system

---

# Acceptance Criteria

## Shared

- Notes remain vertically aligned to their correct staff positions.
- Notes travel smoothly from right to left.
- The fretboard occupies roughly half of the gameplay area.
- Settings prevent generation of impossible notes.
- The selected position and strings are reflected accurately.
- The play boundary defaults near the seventh fret.
- The boundary can be moved without changing core game code.
- The active mode is visually obvious without reading the title.
- The game supports pause, restart, and Play Again.
- Existing unrelated modes are not changed.

## Note Hunt

- A correct eligible note is accepted at any time before the Capture Line.
- Early correct play is never penalized.
- Timing is not included in the score.
- A note reaching the Capture Line is marked missed.
- No beat grid or metronome suggests timing is required.

## Rhythm Challenge

- Correct pitch alone is insufficient outside the timing window.
- Notes align with tempo and written durations.
- Early, perfect, late, wrong-pitch, and missed states are distinct.
- The Hit Zone is visually wider and more prominent than the Capture Line.
- Beat grid and metronome are visible.
- A count-in occurs before gameplay.

---

# Testing Guidance

For each implementation phase:

- Run typecheck.
- Run existing tests.
- Run the production build.
- Add focused unit tests for note eligibility, fretboard mapping, and timing judgment.
- Avoid broad rewrites.
- Preserve existing application behavior.
- Manually test the gameplay in the browser.

Important test cases:

- Same pitch class in different octaves
- Same pitch available on multiple strings
- Exact String rejects the right pitch on the wrong string
- Any Allowed String accepts the right octave on another selected string
- Position filters exclude unreachable notes
- Boundary moved left or right
- Boundary preference persists
- Note Hunt accepts very early correct input
- Rhythm Challenge rejects very early input
- Notes with ledger lines remain aligned while scrolling
- Wave ends correctly when the last note is cleared or missed

---

# Open Decisions

- Final feature name: `Staff Reading`, `Staff Reader`, or another title
- Whether Note Hunt should use a fixed speed or selectable speed
- Whether wave size is fixed or user-selectable
- Whether users see the note name after a miss
- Whether the correct fret is shown after a miss
- Exact scoring formula
- Exact timing-window widths for Rhythm Challenge
- Whether the Capture Line should be called Capture Line, End Line, or Clear Line
- Whether play-boundary movement uses drag, slider, or both
- Which production input method will be supported first
- Whether position presets follow classical naming exactly or use plain fret ranges

---

# Product Success Test

The core question is not whether the app contains many features.

The core question is:

> Does a guitarist understand the game immediately, enjoy translating notation to the fretboard, and voluntarily start another run?

Build and test that loop before adding broader progression or social systems.
