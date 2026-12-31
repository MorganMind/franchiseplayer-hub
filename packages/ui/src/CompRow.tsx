export type CompItem = {
  slug?: string;
  fullName: string;
  meta: string;
  similarityPct: number;
  avatarFill?: string;
};

type Props = {
  comps: CompItem[];
  trackRecord?: { hitRate: string; medianDraft: string; fvVsSlot: string };
  playerHref?: (slug: string) => string;
};

export function CompList({ comps, trackRecord, playerHref }: Props) {
  return (
    <div>
      <p className="mb-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fp-txt-faint)]">
        Closest comps
      </p>
      <p className="mb-2.5 text-xs leading-snug text-[var(--fp-txt-faint)]">
        Athletic profile match; projected FV matches the number on each player card.
      </p>
      {comps.map((c) => (
        <div
          key={c.fullName}
          className="flex items-center gap-3 border-t border-[var(--fp-line)] py-2.5 first:border-t-0"
        >
          <MiniAvatar fill={c.avatarFill ?? "#c99a6e"} />
          <div className="min-w-0 flex-1">
            {c.slug && playerHref ? (
              <a
                href={playerHref(c.slug)}
                className="block text-[13.5px] font-bold hover:text-[var(--fp-gold-tint)]"
              >
                {c.fullName}
              </a>
            ) : (
              <span className="text-[13.5px] font-bold">{c.fullName}</span>
            )}
            <span className="mt-0.5 block font-mono text-[10px] text-[var(--fp-txt-faint)]">{c.meta}</span>
          </div>
          <span className="ml-auto text-right">
            <span className="block font-mono text-[15px] font-extrabold text-[var(--fp-gold-tint)]">
              {Math.round(c.similarityPct)}%
            </span>
            <span className="text-[7.5px] font-bold uppercase tracking-[0.06em] text-[var(--fp-txt-faint)]">
              match
            </span>
          </span>
        </div>
      ))}
      {trackRecord ? (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              ["Hit rate", trackRecord.hitRate],
              ["Median draft", trackRecord.medianDraft],
              ["FV vs slot", trackRecord.fvVsSlot],
            ] as const
          ).map(([l, v]) => (
            <div
              key={l}
              className="rounded-[11px] border border-[var(--fp-line)] bg-[var(--fp-panel-2)] px-1.5 py-3 text-center"
            >
              <div className="font-mono text-lg font-extrabold text-[var(--fp-gold-tint)]">{v}</div>
              <div className="mt-1 text-[8px] font-bold uppercase tracking-[0.05em] text-[var(--fp-txt-faint)]">
                {l}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MiniAvatar({ fill }: { fill: string }) {
  return (
    <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-[9px] bg-[radial-gradient(120%_90%_at_50%_15%,#4a3f2e,#201a11)]">
      <svg
        viewBox="0 0 100 120"
        className="absolute bottom-0 left-1/2 w-[66%] -translate-x-[52%]"
        aria-hidden
      >
        <circle cx="50" cy="40" r="24" fill={fill} />
        <path d="M10 120C10 88 29 72 50 72s40 16 40 48Z" fill={fill} />
      </svg>
    </div>
  );
}
