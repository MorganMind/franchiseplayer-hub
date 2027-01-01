"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { FP_COLOR_MODE_EVENT, isFpLightMode } from "@/lib/fp-color-mode";
import { nflPublicAsset } from "@/lib/paths";
import styles from "./fp-page-loader.module.css";

const BRAND_LOGO_DARK = nflPublicAsset("/fp-icon-light.png");
const BRAND_LOGO_LIGHT = nflPublicAsset("/fp-icon-dark.png");

export type FpPageLoaderVariant = "generic" | "board" | "draft" | "profile";

export function FpPageLoader({
  caption = "Franchise Player",
  sub,
  variant = "generic",
  inline = false,
}: {
  caption?: string;
  sub?: string;
  variant?: FpPageLoaderVariant;
  /** Less vertical padding when nested in a page that already has a header. */
  inline?: boolean;
}) {
  const [lightChrome, setLightChrome] = useState(false);

  useEffect(() => {
    const sync = () => setLightChrome(isFpLightMode());
    sync();
    window.addEventListener(FP_COLOR_MODE_EVENT, sync);
    return () => window.removeEventListener(FP_COLOR_MODE_EVENT, sync);
  }, []);

  return (
    <div
      className={`${styles.wrap} ${inline ? styles.inline : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className={styles.brand}>
        <svg className={styles.traceSvg} viewBox="0 0 88 88" aria-hidden>
          <circle className={styles.traceTrack} cx="44" cy="44" r="40" />
          <circle className={styles.traceRing} cx="44" cy="44" r="40" />
        </svg>
        <div className={styles.logoMark}>
          <Image
            src={lightChrome ? BRAND_LOGO_LIGHT : BRAND_LOGO_DARK}
            alt=""
            width={52}
            height={52}
            className={styles.logoImg}
            priority
          />
        </div>
      </div>
      <p className={styles.caption}>{caption}</p>
      {sub ? <p className={styles.sub}>{sub}</p> : null}
      <div className={styles.skeletonBlock}>{skeletonForVariant(variant)}</div>
    </div>
  );
}

function Sk({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <div className={`${styles.sk} ${className}`} style={style} aria-hidden />;
}

function skeletonForVariant(variant: FpPageLoaderVariant) {
  switch (variant) {
    case "board":
      return (
        <>
          <div className={styles.boardHeader}>
            <Sk style={{ height: 10, width: "28%", opacity: 0.7 }} />
            <Sk style={{ height: 28, width: "42%" }} />
            <Sk style={{ height: 12, width: "72%", maxWidth: 420 }} />
          </div>
          <div className={styles.boardRows}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className={styles.boardRow}>
                <Sk style={{ height: 18 }} />
                <Sk style={{ height: 16 }} />
                <Sk style={{ height: 14 }} />
                <Sk style={{ height: 14 }} />
                <Sk style={{ height: 14 }} />
              </div>
            ))}
          </div>
        </>
      );
    case "draft":
      return (
        <div className={styles.draftGrid}>
          <Sk className={`${styles.draftHero} ${styles.fullWidth}`} />
          <Sk className={`${styles.draftCard} ${styles.fullWidth}`} />
          <Sk className={`${styles.draftCard} ${styles.fullWidth}`} style={{ width: "88%" }} />
          <Sk className={`${styles.draftCard} ${styles.fullWidth}`} style={{ width: "76%" }} />
        </div>
      );
    case "profile":
      return (
        <div className={styles.profileStack}>
          <Sk className={styles.profileHero} />
          <Sk className={`${styles.profileLine} ${styles.fullWidth}`} />
          <Sk className={`${styles.profileLine} ${styles.profileLineShort}`} />
          <Sk className={`${styles.profileLine} ${styles.fullWidth}`} style={{ marginTop: 8 }} />
          <Sk className={`${styles.profileLine} ${styles.fullWidth}`} />
        </div>
      );
    default:
      return (
        <div className={styles.profileStack}>
          <Sk className={`${styles.profileLine} ${styles.fullWidth}`} />
          <Sk className={`${styles.profileLine} ${styles.fullWidth}`} />
          <Sk className={`${styles.profileLine} ${styles.profileLineShort}`} />
        </div>
      );
  }
}