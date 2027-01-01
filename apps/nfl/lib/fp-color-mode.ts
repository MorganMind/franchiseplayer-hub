export type FpColorMode = "light" | "dark";

export const FP_COLOR_MODE_STORAGE_KEY = "fp-nfl-color-mode";
const LEGACY_PALETTE_KEY = "fp-nfl-color-palette";

export const FP_COLOR_MODE_EVENT = "fp-color-mode-change";

export function readFpColorMode(): FpColorMode {
  if (typeof window === "undefined") return "dark";
  try {
    let v = localStorage.getItem(FP_COLOR_MODE_STORAGE_KEY);
    if (v !== "light" && v !== "dark") {
      const legacy = localStorage.getItem(LEGACY_PALETTE_KEY);
      if (legacy === "quartz") {
        v = "light";
        localStorage.setItem(FP_COLOR_MODE_STORAGE_KEY, "light");
        localStorage.removeItem(LEGACY_PALETTE_KEY);
      }
    }
    return v === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyFpColorMode(mode: FpColorMode) {
  const root = document.documentElement;
  if (mode === "light") {
    root.dataset.theme = "light";
    root.style.colorScheme = "light";
  } else {
    delete root.dataset.theme;
    root.style.colorScheme = "dark";
  }
  window.dispatchEvent(new Event(FP_COLOR_MODE_EVENT));
}

export function persistFpColorMode(mode: FpColorMode) {
  try {
    localStorage.setItem(FP_COLOR_MODE_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function isFpLightMode(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.theme === "light";
}