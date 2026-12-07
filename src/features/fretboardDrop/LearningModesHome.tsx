import { ArrowRight, ChevronRight } from "lucide-react";
import { useId, useMemo } from "react";
import blueGuitarPick from "../../assets/fretboard-drop/blue-guitar-pick.png";
import { BrandMark } from "./BrandMark";
import { readDropCareerSummary } from "./dropRunHistory";
import type { GuidedPreferredMode } from "./guided/guidedTypes";

type ModeRowProps = {
  title: string;
  description: string;
  meta: string;
  isLastPlayed?: boolean;
  onSelect: () => void;
};

function ModeRow({ title, description, meta, isLastPlayed = false, onSelect }: ModeRowProps) {
  const id = useId();
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className="home-mode-row group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span id={`${id}-title`} className="text-lg font-semibold tracking-tight text-white">
              {title}
            </span>
            {isLastPlayed ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-200/80">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" aria-hidden="true" />
                Last played
              </span>
            ) : null}
          </span>
          <span id={`${id}-description`} className="mt-1 block text-sm leading-relaxed text-slate-400">
            {description}
          </span>
        </span>
        <span className="hidden shrink-0 text-xs font-medium text-slate-500 sm:block">{meta}</span>
        <ChevronRight
          className="h-5 w-5 shrink-0 text-slate-600 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-slate-300"
          aria-hidden="true"
        />
      </button>
    </li>
  );
}

const HERO_FRETS = 12;
const HERO_INLAYS = [3, 5, 7, 9];

/** Static fretboard illustration with one authored motion: the pick drops toward its fret. */
function HeroBoard() {
  return (
    <div className="home-hero-board" aria-hidden="true">
      <div className="home-hero-lane">
        <span className="home-hero-hitline" />
        <span className="home-hero-pick">
          <img src={blueGuitarPick} alt="" draggable={false} />
          <span>A</span>
        </span>
      </div>
      <div className="home-hero-neck">
        <span className="home-hero-nut" />
        {Array.from({ length: HERO_FRETS }, (_, index) => (
          <span
            key={`fret-${index}`}
            className="home-hero-fret"
            style={{ left: `${((index + 1) / HERO_FRETS) * 100}%` }}
          />
        ))}
        {HERO_INLAYS.map((fret) => (
          <span
            key={`inlay-${fret}`}
            className="home-hero-inlay"
            style={{ left: `${((fret - 0.5) / HERO_FRETS) * 100}%` }}
          />
        ))}
        {Array.from({ length: 6 }, (_, index) => (
          <span
            key={`string-${index}`}
            className="home-hero-string"
            style={{ top: `${10 + index * 16}%`, height: `${1 + index * 0.35}px` }}
          />
        ))}
        <span className="home-hero-target" style={{ left: `${(4.5 / HERO_FRETS) * 100}%`, top: `${10 + 5 * 16}%` }}>
          A
        </span>
      </div>
    </div>
  );
}

export function LearningModesHome({
  lastPlayedMode = null,
  onChooseGuided,
  onChooseFreePlay,
  onChooseNameTheNote,
  onChooseStaffReading,
}: {
  lastPlayedMode?: GuidedPreferredMode | null;
  onChooseGuided: () => void;
  onChooseFreePlay: () => void;
  onChooseNameTheNote: () => void;
  onChooseStaffReading: () => void;
}) {
  const career = useMemo(() => readDropCareerSummary(), []);

  return (
    <div className="home-shell">
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-8">
        <header className="flex h-16 items-center gap-2.5">
          <BrandMark className="h-5 w-5" />
          <span className="fd-display text-[0.95rem] font-bold text-white">Fretboard Drop</span>
        </header>

        <main>
          <section className="home-hero">
            <div className="home-hero-copy">
              <h1 className="text-[2.6rem] font-extrabold leading-[1.02] text-white sm:text-[3.5rem]">
                Know every note on the neck.
              </h1>
              <p className="mt-5 max-w-md text-base leading-relaxed text-slate-300 sm:text-lg">
                A note drops in. Find it on the fretboard before the pick reaches the line.
                Sixty seconds, every string, no looking it up.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <button type="button" onClick={onChooseFreePlay} className="fd-btn-primary">
                  Play Fretboard Drop
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={onChooseGuided} className="fd-btn-quiet">
                  New here? Start guided
                </button>
              </div>
              {career.totalRuns > 0 ? (
                <dl className="mt-8 flex gap-8 text-sm">
                  <div>
                    <dt className="text-slate-500">Best fluency</dt>
                    <dd className="fd-display fd-numeric mt-0.5 text-2xl font-bold text-amber-200">
                      {career.bestFluencyScore}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Runs played</dt>
                    <dd className="fd-display fd-numeric mt-0.5 text-2xl font-bold text-white">{career.totalRuns}</dd>
                  </div>
                </dl>
              ) : null}
            </div>
            <HeroBoard />
          </section>

          <section className="pb-16" aria-labelledby="home-modes-heading">
            <h2 id="home-modes-heading" className="text-sm font-semibold text-slate-400">
              All modes
            </h2>
            <ul className="mt-3 border-t border-white/[0.08]">
              <ModeRow
                title="Fretboard Drop"
                description="Notes fly toward the hit line. Tap the right fret before they land."
                meta="Timed · Survival"
                isLastPlayed={lastPlayedMode === "free-play"}
                onSelect={onChooseFreePlay}
              />
              <ModeRow
                title="Guided Learning"
                description="Thirteen short steps that build recall one note at a time, A through G."
                meta="13 steps"
                isLastPlayed={lastPlayedMode === "guided"}
                onSelect={onChooseGuided}
              />
              <ModeRow
                title="Name the Note"
                description="The reverse drill: see a position on the neck, name the note."
                meta="60 seconds"
                isLastPlayed={lastPlayedMode === "name-the-note"}
                onSelect={onChooseNameTheNote}
              />
              <ModeRow
                title="Staff Reading"
                description="Read treble-clef notation and play it in a focused position."
                meta="Note Hunt · Rhythm"
                onSelect={onChooseStaffReading}
              />
            </ul>
          </section>
        </main>
      </div>
    </div>
  );
}
