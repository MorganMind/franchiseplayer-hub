import type { ReactNode } from "react";
import { NflHeader } from "./nfl-header";
import { FpColorModeToggle } from "./fp-color-mode-toggle";

export function NflSiteChrome({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--fp-bg)] pb-[var(--fp-site-footer-h)] text-[var(--fp-txt)]">
      <NflHeader />
      {children}
      <footer className="fixed inset-x-0 bottom-0 z-40 flex h-[var(--fp-site-footer-h)] items-center border-t border-[var(--fp-border)] bg-[var(--fp-bg)] px-4 text-xs text-[var(--fp-txt-muted)]">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <p className="hidden min-w-0 flex-1 text-left leading-relaxed sm:block">
            Independent fan/education site — not affiliated with or endorsed by the NFL, NCAA, or
            any league.
          </p>
          <p className="min-w-0 flex-1 text-left leading-relaxed sm:hidden">
            Fan/education site — not NFL/NCAA.
          </p>
          <FpColorModeToggle />
        </div>
      </footer>
    </div>
  );
}