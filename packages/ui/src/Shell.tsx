import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  nav?: ReactNode;
  homeHref?: string;
};

export function FpShell({ children, nav, homeHref = "/" }: Props) {
  return (
    <div className="min-h-screen bg-[var(--fp-bg)] text-[var(--fp-txt)]">
      <header className="border-b border-[var(--fp-border)] bg-[var(--fp-panel)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <a href={homeHref} className="text-sm font-bold tracking-wide text-[var(--fp-gold-bright)]">
            Franchise Player
          </a>
          {nav}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      <footer className="border-t border-[var(--fp-border)] py-8 text-center text-xs text-[var(--fp-txt-muted)]">
        Independent fan/education site — not affiliated with or endorsed by the NFL, NCAA, or
        any league.
      </footer>
    </div>
  );
}