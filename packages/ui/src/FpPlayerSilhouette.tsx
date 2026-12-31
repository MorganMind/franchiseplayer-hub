"use client";

import { useState } from "react";

/** `public/fp-player-0.png` with Next `basePath` (e.g. `/nfl`). */
export function fpPlayerSilhouetteSrc(): string {
  const base = (process.env.NEXT_PUBLIC_BASE_PATH ?? "/nfl").replace(/\/$/, "");
  if (!base || base === "/") return "/fp-player-0.png";
  return `${base}/fp-player-0.png`;
}

export const FP_PLAYER_SILHOUETTE_SRC = fpPlayerSilhouetteSrc();

function SilhouetteSvg({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 120"
      className={`h-[88%] w-[88%] object-contain object-bottom opacity-40 ${className}`}
      aria-hidden
    >
      <circle cx="50" cy="42" r="26" fill="rgba(245,231,184,0.55)" />
      <path
        d="M6 120 C6 84 28 66 50 66 C72 66 94 84 94 120 Z"
        fill="rgba(245,231,184,0.55)"
      />
    </svg>
  );
}

type Props = {
  className?: string;
  imgClassName?: string;
  assetSrc?: string;
  /** When false, only the figure (parent supplies frame/border). */
  framed?: boolean;
};

export function FpPlayerSilhouette({
  className = "",
  imgClassName = "",
  assetSrc,
  framed = true,
}: Props) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = assetSrc ?? fpPlayerSilhouetteSrc();

  const figure =
    imgFailed ? (
      <SilhouetteSvg className={imgClassName} />
    ) : (
      <img
        src={src}
        alt=""
        className={`fp-player-silhouette-img h-[88%] w-[88%] object-contain object-bottom ${imgClassName}`}
        style={{ filter: "brightness(0.35)" }}
        onError={() => setImgFailed(true)}
      />
    );

  if (!framed) {
    return <div className={`grid place-items-end ${className}`}>{figure}</div>;
  }

  return (
    <div
      className={`grid place-items-end overflow-hidden rounded-[7px] border border-[var(--fp-border)] bg-[radial-gradient(120%_90%_at_50%_10%,#4a3f2e,#1a150e_72%)] ${className}`}
    >
      {figure}
    </div>
  );
}