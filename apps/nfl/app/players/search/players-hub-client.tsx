"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { fpPlayerSilhouetteSrc } from "@fp/ui";

import type {
  DirectoryAlumniCard,
  PlayerSearchResult,
  PlayersDirectoryFeatured,
} from "@/lib/api";
import { fetchPlayersDirectoryFeaturedClient } from "@/lib/api-client";
import { formatPlayerName } from "@/lib/decode-html-entities";
import type { ProspectSummary } from "@/lib/types";
import { playerProfileRoute } from "@/lib/paths";
import styles from "./players-hub.module.css";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

const SILHOUETTE = fpPlayerSilhouetteSrc();

function usableHeadshot(url: string | null | undefined): string | null {
  const u = url?.trim();
  if (!u) return null;
  try {
    const parsed = new URL(u);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return u;
  } catch {
    return null;
  }
  return null;
}

function PlayerCardShot({
  headshotUrl,
  rankLabel,
}: {
  headshotUrl?: string | null;
  rankLabel?: string | null;
}) {
  const url = usableHeadshot(headshotUrl);
  const [failed, setFailed] = useState(false);

  return (
    <div className={styles.cardShot}>
      {rankLabel ? <span className={styles.cardRank}>{rankLabel}</span> : null}
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className={styles.cardShotImg}
          onError={() => setFailed(true)}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={SILHOUETTE}
          alt=""
          className={styles.cardShotImg}
          style={{ objectFit: "contain", objectPosition: "bottom", filter: "brightness(0.4)" }}
        />
      )}
    </div>
  );
}

function ProspectPreviewCard({ p }: { p: ProspectSummary }) {
  const rank = p.consensusRank != null ? `#${p.consensusRank}` : null;
  return (
    <Link href={playerProfileRoute(p.slug)} className={styles.card}>
      <PlayerCardShot headshotUrl={p.headshotUrl} rankLabel={rank} />
      <div className={styles.cardBody}>
        <h3 className={styles.cardName}>{formatPlayerName(p.fullName)}</h3>
        <p className={styles.cardMeta}>
          <span className={styles.cardPos}>{p.position}</span>
          {p.school ? ` · ${p.school}` : ""}
        </p>
        {p.fvProjected != null ? (
          <p className={styles.cardFv}>FP {p.fvProjected.toFixed(1)}</p>
        ) : null}
      </div>
    </Link>
  );
}

function AlumniPreviewCard({ p }: { p: DirectoryAlumniCard }) {
  const fp = p.fvProjected;
  return (
    <Link href={playerProfileRoute(p.slug)} className={styles.card}>
      <PlayerCardShot
        headshotUrl={p.headshotUrl}
        rankLabel={fp != null ? `${fp.toFixed(0)} FP` : "99+"}
      />
      <div className={styles.cardBody}>
        <h3 className={styles.cardName}>{formatPlayerName(p.fullName)}</h3>
        <p className={styles.cardMeta}>
          <span className={styles.cardPos}>{p.position}</span>
          {p.school ? ` · ${p.school}` : ""}
          {p.draftYear ? ` · '${String(p.draftYear).slice(-2)}` : ""}
        </p>
        {fp != null ? (
          <p className={styles.cardFv}>{Math.round(fp)}th percentile</p>
        ) : null}
      </div>
    </Link>
  );
}

export function PlayersHubClient({ featured }: { featured: PlayersDirectoryFeatured }) {
  const [hubFeatured, setHubFeatured] = useState(featured);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PlayerSearchResult[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetchPlayersDirectoryFeaturedClient().then((next) => {
      if (!cancelled && next.topProspects.length > 0) {
        setHubFeatured(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const runSearch = useCallback(async (q: string) => {
    if (q.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/nfl/players/search?q=${encodeURIComponent(q)}`,
      );
      if (!res.ok) throw new Error("Search failed");
      const body = (await res.json()) as { data?: PlayerSearchResult[] };
      setResults(body.data ?? []);
    } catch {
      setError("Could not search right now. Try again in a moment.");
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runSearch(query);
  }, [query, runSearch]);

  const searching = query.length >= 2;

  return (
    <div className={styles.wrap}>
      <header className={styles.hero}>
        <p className={styles.heroEyebrow}>Profiles</p>
        <h1 className={styles.heroTitle}>Players</h1>
        <p className={styles.heroSub}>
          Prospects and combine alumni on one FP Score scale.
        </p>
        <div className={styles.search}>
          <div className={styles.searchField}>
            <span className={styles.searchIcon} aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            <label className="sr-only" htmlFor="player-hub-search">
              Search players
            </label>
            <input
              id="player-hub-search"
              type="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search by name or school"
              className={styles.searchInput}
              autoComplete="off"
            />
          </div>
        </div>
      </header>

      {searching ? (
        <section className={styles.section} aria-label="Search results">
          {loading ? <p className={styles.empty}>Searching…</p> : null}
          {error ? <p className={styles.empty}>{error}</p> : null}
          {!loading && !error && results.length === 0 ? (
            <p className={styles.empty}>No players match.</p>
          ) : null}
          {!loading && !error && results.length > 0 ? (
            <div className={styles.results}>
              {results.map((p) => (
                <Link
                  key={p.id}
                  href={p.slug ? playerProfileRoute(p.slug) : "#"}
                  className={styles.resultRow}
                >
                  <span>
                    <span className={styles.resultName}>
                      {formatPlayerName(p.fullName)}
                    </span>
                    <span className={styles.resultSub}>
                      {[p.position, p.school, p.status === "historical" ? "Alumni" : p.status === "prospect" ? "Prospect" : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </span>
                  </span>
                  <span className={styles.resultFv}>
                    {p.fvProjected != null ? `${p.fvProjected.toFixed(1)} FP` : "→"}
                  </span>
                </Link>
              ))}
            </div>
          ) : null}
        </section>
      ) : (
        <>
          <section className={styles.section} aria-labelledby="hub-top-prospects">
            <div className={styles.sectionHd}>
              <h2 id="hub-top-prospects" className={styles.sectionTitle}>
                Consensus top 15
              </h2>
              <span className={styles.sectionSub}>2027 big board</span>
            </div>
            <div className={styles.cardGrid}>
              {hubFeatured.topProspects.map((p) => (
                <ProspectPreviewCard key={p.slug} p={p} />
              ))}
            </div>
          </section>

          {hubFeatured.eliteAlumni.length > 0 ? (
            <section className={styles.section} aria-labelledby="hub-elite-alumni">
              <div className={styles.sectionHd}>
                <h2 id="hub-elite-alumni" className={styles.sectionTitle}>
                  99+ FP alumni
                </h2>
                <span className={styles.sectionSub}>Elite combine profiles</span>
              </div>
              <div className={styles.cardGridWide}>
                {hubFeatured.eliteAlumni.map((p) => (
                  <AlumniPreviewCard key={p.slug} p={p} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}