import { goldBarGradient, goldRampHex } from "./gold";

export type ScoreBarRow = {
  key: string;
  label: string;
  rawDisplay?: string;
  score: number;
};

type Props = {
  rows: ScoreBarRow[];
  showHeader?: boolean;
};

export function ScoreBarTable({ rows, showHeader = true }: Props) {
  return (
    <div>
      {showHeader ? (
        <div className="mb-1.5 grid grid-cols-[104px_54px_1fr_32px] gap-3 font-mono text-[8.5px] font-bold uppercase tracking-[0.06em] text-[var(--fp-txt-faint)]">
          <span>Trait</span>
          <span className="text-right">Raw</span>
          <span />
          <span className="text-right">Score</span>
        </div>
      ) : null}
      {rows.map((row) => (
        <div
          key={row.key}
          className="grid grid-cols-[104px_54px_1fr_32px] items-center gap-3 py-1.5"
        >
          <span className="text-[12.5px] font-semibold text-[var(--fp-txt-dim)]">{row.label}</span>
          <span className="text-right font-mono text-[11px] text-[var(--fp-txt-faint)]">
            {row.rawDisplay ?? "—"}
          </span>
          <div className="relative h-[9px] overflow-hidden rounded-[5px] bg-[#19160f]">
            <div
              className="absolute inset-y-0 left-0 rounded-[5px]"
              style={{
                width: `${Math.max(0, Math.min(100, row.score))}%`,
                background: goldBarGradient(row.score),
              }}
            />
          </div>
          <span
            className="text-right font-mono text-sm font-extrabold"
            style={{ color: goldRampHex(row.score) }}
          >
            {Math.round(row.score)}
          </span>
        </div>
      ))}
    </div>
  );
}