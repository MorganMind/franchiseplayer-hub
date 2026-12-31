"use client";

import { FpPlayerSilhouette } from "./FpPlayerSilhouette";

type Props = {
  positionLabel?: string;
  className?: string;
};

/** Hero / modal player card when no headshot is available. */
export function PlayerSilhouette({ positionLabel, className = "" }: Props) {
  return (
    <div className={`relative aspect-[4/5] ${className}`}>
      <FpPlayerSilhouette className="h-full w-full rounded-[14px] border-[var(--fp-border-gold)]" />
      {positionLabel ? (
        <span className="absolute left-2.5 top-2.5 z-10 rounded-[5px] bg-[var(--fp-grad-gold)] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-[0.1em] text-[#100d06]">
          {positionLabel}
        </span>
      ) : null}
    </div>
  );
}