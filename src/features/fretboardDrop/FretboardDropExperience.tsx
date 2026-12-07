import { useEffect, useState } from "react";
import { FretboardDropGame } from "./FretboardDropGame";
import { ExperienceHeader } from "./ExperienceHeader";
import { LearningModesHome } from "./LearningModesHome";
import { NameTheNoteGame } from "./nameTheNote/NameTheNoteGame";
import { StaffReadingPage } from "../staffReading/StaffReadingPage";
import {
  GuidedLearningPath,
  readGuidedPreferredMode,
  writeGuidedPreferredMode,
  type GuidedPreferredMode,
} from "./guided";

export const IS_GUIDED_LEARNING_AVAILABLE = true;

const MODE_TITLES: Record<GuidedPreferredMode, string> = {
  guided: "Guided Learning",
  "free-play": "Fretboard Drop",
  "name-the-note": "Name the Note",
};

export type ExperienceScreen = "home" | GuidedPreferredMode | "staff-reading";

export function getInitialExperienceMode(
  storedMode: GuidedPreferredMode | null,
): GuidedPreferredMode | null {
  return storedMode;
}

export function FretboardDropExperience() {
  const storedMode = readGuidedPreferredMode();
  const [screen, setScreen] = useState<ExperienceScreen>("home");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  function goHome() {
    setScreen("home");
  }

  function chooseMode(mode: GuidedPreferredMode) {
    writeGuidedPreferredMode(mode);
    setScreen(mode);
  }

  if (screen === "home") {
    return (
      <LearningModesHome
        lastPlayedMode={storedMode}
        onChooseGuided={() => chooseMode("guided")}
        onChooseFreePlay={() => chooseMode("free-play")}
        onChooseNameTheNote={() => chooseMode("name-the-note")}
        onChooseStaffReading={() => setScreen("staff-reading")}
      />
    );
  }

  if (screen === "staff-reading") {
    return <StaffReadingPage onBack={goHome} />;
  }

  if (!IS_GUIDED_LEARNING_AVAILABLE) {
    return <FretboardDropGame />;
  }

  return (
    <div className="experience-root">
      <ExperienceHeader title={MODE_TITLES[screen]} onBackToHome={goHome} />
      {/* Only the active mode is mounted: leaving a mode ends any run in progress
          instead of leaving its timers and key handlers running off-screen. */}
      <div className="experience-mode" key={screen}>
        {screen === "guided" ? (
          <GuidedLearningPath onSwitchToFreePlay={() => chooseMode("free-play")} />
        ) : screen === "free-play" ? (
          <FretboardDropGame />
        ) : (
          <NameTheNoteGame onBackToFreePlay={() => chooseMode("free-play")} />
        )}
      </div>
    </div>
  );
}
