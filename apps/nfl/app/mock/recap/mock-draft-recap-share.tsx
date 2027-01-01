"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SavedMockDraft } from "@/lib/api";
import {
  mockDraftShareImageUrl,
  sanitizeShareHandle,
  SHARE_HANDLE_STORAGE_KEY,
} from "@/lib/draft-share-card";
import { nflPath } from "@/lib/paths";
import styles from "./mock-draft-recap-page.module.css";

type Props = {
  draft: SavedMockDraft;
  teamName: string;
  gradeLabel: string | null;
};

export function MockDraftRecapShare({ draft, teamName, gradeLabel }: Props) {
  const draftId = draft.shareSlug || draft.id;
  const [handle, setHandle] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SHARE_HANDLE_STORAGE_KEY);
      if (stored) setHandle(stored);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const safe = sanitizeShareHandle(handle);
    if (!safe) return;
    try {
      localStorage.setItem(SHARE_HANDLE_STORAGE_KEY, safe);
    } catch {
      /* ignore */
    }
  }, [handle]);

  const safeHandle = sanitizeShareHandle(handle);
  const shareImg = useMemo(
    () =>
      mockDraftShareImageUrl(draftId, {
        format: "share",
        handle: safeHandle || undefined,
      }),
    [draftId, safeHandle],
  );

  const downloadHref = useMemo(
    () =>
      mockDraftShareImageUrl(draftId, {
        format: "share",
        handle: safeHandle || undefined,
      }),
    [draftId, safeHandle],
  );

  const pageUrl = useMemo(() => {
    if (typeof window === "undefined") return nflPath(`/mock/${draftId}`);
    return window.location.href;
  }, [draftId]);

  const onNativeShare = useCallback(async () => {
    setSharing(true);
    try {
      const res = await fetch(downloadHref);
      if (!res.ok) throw new Error("fetch failed");
      const blob = await res.blob();
      const file = new File([blob], `mock-draft-${draftId}.png`, {
        type: "image/png",
      });
      const shareData: ShareData = {
        title: `${teamName} mock draft`,
        text: `My ${draft.draftClassYear ?? ""} mock draft class on Franchise Player`,
        url: pageUrl,
        files: [file],
      };
      if (navigator.share && navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
        return;
      }
      const tweet = new URL("https://twitter.com/intent/tweet");
      tweet.searchParams.set("url", pageUrl);
      tweet.searchParams.set(
        "text",
        `My ${draft.draftClassYear ?? ""} ${teamName} mock draft class`,
      );
      window.open(tweet.toString(), "_blank", "noopener,noreferrer");
    } catch {
      const tweet = new URL("https://twitter.com/intent/tweet");
      tweet.searchParams.set("url", pageUrl);
      window.open(tweet.toString(), "_blank", "noopener,noreferrer");
    } finally {
      setSharing(false);
    }
  }, [downloadHref, draft.draftClassYear, draftId, pageUrl, teamName]);

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.eyebrow}>Draft recap</div>
        <h1 className={styles.title}>{teamName}</h1>
        <p className={styles.sub}>
          {draft.draftClassYear ?? "—"} mock draft — saved class summary and share
          card.
        </p>
        {gradeLabel ? (
          <div className={styles.gradeRow}>
            <div className={styles.gradeRing} aria-hidden>
              {gradeLabel}
            </div>
            <p className={styles.gradeCopy}>
              Class grade uses average projected franchise value across your
              picks. The share card below highlights value vs consensus slot and
              your best-value pick — without repeating the grade on the image.
            </p>
          </div>
        ) : null}
      </section>

      <section className={styles.sharePanel} aria-labelledby="share-card-title">
        <h2 id="share-card-title" className={styles.shareHd}>
          Share card
        </h2>
        <div className={styles.cardPreview}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={shareImg}
            alt={`${teamName} mock draft share card`}
            width={1200}
            height={1500}
          />
        </div>
        <div className={styles.handleRow}>
          <label htmlFor="share-handle">Sign the card (optional)</label>
          <input
            id="share-handle"
            className={styles.handleInput}
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="yourhandle"
            maxLength={21}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className={styles.actions}>
          <a
            className={styles.btnPrimary}
            href={downloadHref}
            download={`mock-draft-${draftId}.png`}
          >
            Download PNG
          </a>
          <button
            type="button"
            className={styles.btnGhost}
            onClick={() => void onNativeShare()}
            disabled={sharing}
          >
            {sharing ? "Sharing…" : "Share"}
          </button>
        </div>
      </section>
    </div>
  );
}