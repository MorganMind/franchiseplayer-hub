import { goldForScore } from "./gold";

export type ScoreBarRow = {
  key: string;
  label: string;
  rawDisplay?: string;
  score: number;
};

type Props = {
  rows: ScoreBarRow[];
  title?: string;
};

export function ScoreBarList({ rows, title }: Props) {
  return (
    <section className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
      {title ? (
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
          {title}
        </h3>
      ) : null}
      <ul className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <li key={row.key} className="grid grid-cols-[1fr_auto] items-center gap-3">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-[var(--fp-txt)]">{row.label}</span>
                {row.rawDisplay ? (
                  <span className="font-mono text-xs text-[var(--fp-txt-muted)]">
                    {row.rawDisplay}
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--fp-bg)]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(0, Math.min(100, row.score))}%`,
                    background: goldForScore(row.score),
                  }}
                />
              </div>
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-[var(--fp-gold-bright)]">
              {Math.round(row.score)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}