"use client";

import { useState } from "react";

import type { CompItem } from "@fp/ui";
import { playerProfilePath } from "@/lib/paths";

const OVERLAY_COLORS = ["#e8a75c", "#6eb5d9", "#8fd49a"] as const;

type Props = {
  comps: CompItem[];
  activeOverlays: Set<string>;
  onToggleOverlay: (slug: string) => void;
};

export function CompsWithOverlay({ comps, activeOverlays, onToggleOverlay }: Props) {
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);

  return (
    <div>
      <p className="mb-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fp-txt-faint)]">
        Closest comps
      </p>
      <p className="mb-2.5 text-xs leading-snug text-[var(--fp-txt-faint)]">
        Click a name to open their profile. Hover for{" "}
        <span className="text-[var(--fp-txt-dim)]">Overlay</span> to compare on the chart.
      </p>
      {comps.map((c, i) => {
        const slug = c.slug ?? "";
        const onChart = slug ? activeOverlays.has(slug) : false;
        const color = OVERLAY_COLORS[i % OVERLAY_COLORS.length];
        const showOverlayBtn = hoveredSlug === slug && Boolean(slug);

        return (
          <div
            key={`${c.fullName}-${slug}`}
            className="relative flex items-center gap-3 border-t border-[var(--fp-line)] py-2.5 first:border-t-0"
            onMouseEnter={() => slug && setHoveredSlug(slug)}
            onMouseLeave={() => setHoveredSlug(null)}
          >
            <span
              className="h-9 w-1 shrink-0 rounded-full"
              style={{ backgroundColor: onChart ? color : "transparent", opacity: onChart ? 1 : 0.25 }}
              aria-hidden
            />
            <MiniAvatar fill={c.avatarFill ?? color} />
            <div className="min-w-0 flex-1">
              {slug ? (
                <a
                  href={playerProfilePath(slug)}
                  className="block text-[13.5px] font-bold hover:text-[var(--fp-gold-tint)]"
                >
                  {c.fullName}
                </a>
              ) : (
                <span className="text-[13.5px] font-bold">{c.fullName}</span>
              )}
              <span className="mt-0.5 block font-mono text-[10px] text-[var(--fp-txt-faint)]">{c.meta}</span>
            </div>
            {showOverlayBtn ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleOverlay(slug);
                }}
                className="shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide transition-colors"
                style={{
                  borderColor: color,
                  color: onChart ? "#100d06" : color,
                  backgroundColor: onChart ? color : "transparent",
                }}
              >
                {onChart ? "On chart" : "Overlay"}
              </button>
            ) : (
              <span className="ml-auto text-right">
                <span className="block font-mono text-[15px] font-extrabold text-[var(--fp-gold-tint)]">
                  {Math.round(c.similarityPct)}%
                </span>
                <span className="text-[7.5px] font-bold uppercase tracking-[0.06em] text-[var(--fp-txt-faint)]">
                  match
                </span>
              </span>
            )}
            {!showOverlayBtn ? null : (
              <span className="absolute right-2 top-1 font-mono text-[10px] text-[var(--fp-txt-faint)]">
                {Math.round(c.similarityPct)}%
              </span>
            )}
          </div>
        );
      })}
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

export { OVERLAY_COLORS };