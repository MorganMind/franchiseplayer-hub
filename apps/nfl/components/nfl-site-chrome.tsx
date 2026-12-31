import type { ReactNode } from "react";
import { NflHeader } from "./nfl-header";

export function NflSiteChrome({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--fp-bg)] text-[var(--fp-txt)]">
      <NflHeader />
      {children}
      <footer className="border-t border-[var(--fp-border)] py-8 text-center text-xs text-[var(--fp-txt-muted)]">
        Independent fan/education site — not affiliated with or endorsed by the NFL, NCAA, or any
        league.
      </footer>
    </div>
  );
}