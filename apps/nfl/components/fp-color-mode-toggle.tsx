"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  applyFpColorMode,
  FP_COLOR_MODE_EVENT,
  type FpColorMode,
  persistFpColorMode,
  readFpColorMode,
} from "@/lib/fp-color-mode";
import styles from "./fp-color-mode-toggle.module.css";

function subscribe(onStoreChange: () => void) {
  window.addEventListener(FP_COLOR_MODE_EVENT, onStoreChange);
  return () => window.removeEventListener(FP_COLOR_MODE_EVENT, onStoreChange);
}

function MoonIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M21 14.5A8.5 8.5 0 0 1 9.5 3 7 7 0 1 0 21 14.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="3.75" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 2.5v2.25M12 19.25V21.5M4.1 4.1l1.59 1.59M18.31 18.31l1.59 1.59M2.5 12h2.25M19.25 12H21.5M4.1 19.9l1.59-1.59M18.31 5.69l1.59-1.59"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FpColorModeToggle() {
  const mode = useSyncExternalStore(
    subscribe,
    () => readFpColorMode(),
    (): FpColorMode => "dark",
  );

  const toggle = useCallback(() => {
    const next: FpColorMode = mode === "light" ? "dark" : "light";
    persistFpColorMode(next);
    applyFpColorMode(next);
  }, [mode]);

  const isLight = mode === "light";

  return (
    <button
      type="button"
      className={styles.wrap}
      role="switch"
      aria-checked={isLight}
      aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
      onClick={toggle}
    >
      <span
        className={`${styles.track} ${isLight ? styles.trackOn : ""}`}
        aria-hidden
      >
        <span className={styles.iconMoon}>
          <MoonIcon />
        </span>
        <span className={styles.iconSun}>
          <SunIcon />
        </span>
        <span className={styles.thumb} />
      </span>
    </button>
  );
}