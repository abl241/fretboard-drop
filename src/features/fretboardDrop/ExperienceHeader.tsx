import { ChevronLeft } from "lucide-react";
import { BrandMark } from "./BrandMark";

export function ExperienceHeader({
  title,
  onBackToHome,
}: {
  title: string;
  onBackToHome: () => void;
}) {
  return (
    <header className="experience-header">
      <div className="experience-header-inner">
        <button
          type="button"
          onClick={onBackToHome}
          aria-label="Back to all modes"
          className="-ml-1.5 inline-flex h-9 items-center gap-1 rounded-md pl-1 pr-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Modes
        </button>
        <span className="h-4 w-px bg-white/12" aria-hidden="true" />
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark className="h-4 w-4 shrink-0" />
          <p className="truncate text-sm font-semibold text-slate-100">{title}</p>
        </div>
      </div>
    </header>
  );
}
