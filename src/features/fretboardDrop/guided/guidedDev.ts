import { isDebugUiEnabled } from "@/lib/debugFlags";
import { GUIDED_STEPS } from "./guidedSteps";
import type { GuidedStepDefinition, GuidedStepId } from "./guidedTypes";

/** The step launcher is a developer tool: dev build plus `?debug` in the URL. */
export function isGuidedDevToolsEnabled(isEnabled = isDebugUiEnabled()): boolean {
  return isEnabled;
}

export function getGuidedDevStepOptionLabel(step: GuidedStepDefinition): string {
  return `${step.partLabel} · ${step.title}`;
}

export function getGuidedDevStepOptions(): readonly { id: GuidedStepId; label: string }[] {
  return GUIDED_STEPS.map((step) => ({
    id: step.id,
    label: getGuidedDevStepOptionLabel(step),
  }));
}
