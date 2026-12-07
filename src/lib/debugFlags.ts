/** Developer overlays stay hidden unless explicitly requested with `?debug` in a dev build. */
export function isDebugUiEnabled(isDev: boolean = import.meta.env.DEV): boolean {
  if (!isDev || typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).has("debug");
}

export const SHOW_DEBUG_HUD = isDebugUiEnabled();
