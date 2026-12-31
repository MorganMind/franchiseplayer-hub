import type { ReactNode } from "react";

export function PlayerSection({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-[var(--fp-line)] px-8 py-[26px] first:border-t-0 max-sm:px-5">
      <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fp-txt-faint)]">
        {title}
      </p>
      {subtitle ? (
        <p className="mb-4 text-xs leading-snug text-[var(--fp-txt-faint)]">{subtitle}</p>
      ) : null}
      {children}
    </section>
  );
}