type Props = {
  value: number;
  tag?: string;
  percentileLine?: string;
};

/** 132×132 arc gauge from fp_player_page_v2.html */
export function FVGauge({ value, tag = "Projected FV", percentileLine }: Props) {
  const val = Math.max(0, Math.min(100, value));
  const cx = 66;
  const cy = 66;
  const r = 54;
  const startDeg = 135;
  const endDeg = 135 + (270 * val) / 100;

  function arcPath(a0: number, a1: number) {
    const p0 = [cx + r * Math.cos((a0 * Math.PI) / 180), cy + r * Math.sin((a0 * Math.PI) / 180)];
    const p1 = [cx + r * Math.cos((a1 * Math.PI) / 180), cy + r * Math.sin((a1 * Math.PI) / 180)];
    const lg = a1 - a0 > 180 ? 1 : 0;
    return `M ${p0[0]} ${p0[1]} A ${r} ${r} 0 ${lg} 1 ${p1[0]} ${p1[1]}`;
  }

  const display = Number.isInteger(val) ? String(val) : val.toFixed(1);

  return (
    <div className="text-center max-[720px]:border-l-0 max-[720px]:pl-0 border-l border-[var(--fp-line)] pl-[26px]">
      <div className="relative mx-auto h-[132px] w-[132px]">
        <svg viewBox="0 0 132 132" className="h-full w-full">
          <defs>
            <linearGradient id="fp-gauge-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#c9a84c" />
              <stop offset="1" stopColor="#f5e7b8" />
            </linearGradient>
          </defs>
          <path
            d={arcPath(135, 405)}
            fill="none"
            stroke="#1b1810"
            strokeWidth={8}
            strokeLinecap="round"
          />
          <path
            d={arcPath(startDeg, endDeg)}
            fill="none"
            stroke="url(#fp-gauge-grad)"
            strokeWidth={8}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="font-mono text-[40px] font-extrabold leading-none"
            style={{
              background: "var(--fp-grad-gold)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            {display}
          </span>
          <span className="mt-[3px] font-mono text-[7.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--fp-gold-muted)]">
            FV
          </span>
        </div>
      </div>
      <span className="mt-2.5 inline-block rounded-[5px] bg-[var(--fp-grad-gold)] px-[9px] py-[3px] font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-[#100d06]">
        {tag}
      </span>
      {percentileLine ? (
        <p className="mt-2 font-mono text-[11px] text-[var(--fp-txt-dim)]">{percentileLine}</p>
      ) : null}
    </div>
  );
}