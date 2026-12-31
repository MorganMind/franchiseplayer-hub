"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import type { PlayerSearchResult } from "@/lib/api";
import { formatPlayerName } from "@/lib/decode-html-entities";
import type { ProspectSummary } from "@/lib/types";
import styles from "./compare.module.css";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

const POS_FILTERS = [
  "All",
  "QB",
  "RB",
  "WR",
  "TE",
  "OT",
  "IOL",
  "EDGE",
  "LB",
  "DB",
] as const;

type PosFilter = (typeof POS_FILTERS)[number];

type SlotPlayer = {
  slug: string;
  fullName: string;
  position?: string | null;
  school?: string | null;
};

function posMatches(filter: PosFilter, position?: string | null, group?: string | null): boolean {
  if (filter === "All") return true;
  const p = (position ?? "").toUpperCase();
  const g = (group ?? "").toUpperCase();
  if (filter === "DB") return ["CB", "S", "FS", "SS", "DB", "SAF"].includes(p) || g === "CB" || g === "S";
  if (filter === "IOL") return ["OG", "C", "G", "LG", "RG", "IOL", "OL"].includes(p) || g === "IOL";
  if (filter === "OT") return ["OT", "T", "LT", "RT"].includes(p) || g === "OT";
  if (filter === "EDGE") return ["EDGE", "DE", "OLB", "DL"].includes(p) || g === "EDGE";
  return p === filter || g === filter;
}

export function ComparePicker({
  slugA,
  slugB,
  playerA,
  playerB,
  suggestions,
}: {
  slugA?: string;
  slugB?: string;
  playerA: SlotPlayer | null;
  playerB: SlotPlayer | null;
  suggestions: ProspectSummary[];
}) {
  const router = useRouter();
  const [activeSlot, setActiveSlot] = useState<"a" | "b">("a");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [posFilter, setPosFilter] = useState<PosFilter>("All");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<PlayerSearchResult[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 280);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    if (slugA && !slugB) setActiveSlot("b");
    else if (!slugA) setActiveSlot("a");
  }, [slugA, slugB]);

  const pushCompare = useCallback(
    (a?: string, b?: string) => {
      const params = new URLSearchParams();
      if (a) params.set("a", a);
      if (b) params.set("b", b);
      const q = params.toString();
      router.push(q ? `/compare?${q}` : "/compare");
    },
    [router],
  );

  const assignToSlot = useCallback(
    (slug: string, fullName: string, position?: string | null, school?: string | null) => {
      if (activeSlot === "a") {
        pushCompare(slug, slugB);
        setActiveSlot("b");
      } else {
        pushCompare(slugA, slug);
      }
      void fullName;
      void position;
      void school;
    },
    [activeSlot, pushCompare, slugA, slugB],
  );

  const runSearch = useCallback(async (q: string) => {
    if (q.length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/nfl/players/search?q=${encodeURIComponent(q)}&limit=50`,
      );
      if (!res.ok) throw new Error("search failed");
      const body = (await res.json()) as { data?: PlayerSearchResult[] };
      setResults(body.data ?? []);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runSearch(query);
  }, [query, runSearch]);

  const filteredResults = useMemo(
    () =>
      results.filter((r) =>
        posMatches(posFilter, r.position, r.positionGroup),
      ),
    [results, posFilter],
  );

  const filteredSuggestions = useMemo(
    () =>
      suggestions
        .filter((p) => posMatches(posFilter, p.position, p.positionGroup))
        .slice(0, 10),
    [suggestions, posFilter],
  );

  const slotA = playerA;
  const slotB = playerB;

  return (
    <div className={styles.wrap}>
      <div className={styles.slots}>
        <button
          type="button"
          className={`${styles.slot} ${activeSlot === "a" ? styles.slotActive : ""}`}
          onClick={() => setActiveSlot("a")}
        >
          <div className={styles.slotLabel}>Player A</div>
          {slotA ? (
            <>
              <div className={styles.slotName}>{formatPlayerName(slotA.fullName)}</div>
              <div className={styles.slotMeta}>
                {[slotA.position, slotA.school].filter(Boolean).join(" · ")}
              </div>
              <button
                type="button"
                className={styles.slotClear}
                onClick={(e) => {
                  e.stopPropagation();
                  pushCompare(undefined, slugB);
                  setActiveSlot("a");
                }}
              >
                Clear
              </button>
            </>
          ) : (
            <div className={styles.slotEmpty}>Select a player below</div>
          )}
        </button>

        <button
          type="button"
          className={styles.swapBtn}
          aria-label="Swap players"
          onClick={() => pushCompare(slugB, slugA)}
          disabled={!slugA || !slugB}
        >
          ⇄
        </button>

        <button
          type="button"
          className={`${styles.slot} ${activeSlot === "b" ? styles.slotActive : ""}`}
          onClick={() => setActiveSlot("b")}
        >
          <div className={styles.slotLabel}>Player B</div>
          {slotB ? (
            <>
              <div className={styles.slotName}>{formatPlayerName(slotB.fullName)}</div>
              <div className={styles.slotMeta}>
                {[slotB.position, slotB.school].filter(Boolean).join(" · ")}
              </div>
              <button
                type="button"
                className={styles.slotClear}
                onClick={(e) => {
                  e.stopPropagation();
                  pushCompare(slugA, undefined);
                  setActiveSlot("b");
                }}
              >
                Clear
              </button>
            </>
          ) : (
            <div className={styles.slotEmpty}>Select a player below</div>
          )}
        </button>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchRow}>
          <label className="sr-only" htmlFor="compare-search">
            Search to add player
          </label>
          <div className={styles.searchField}>
          <span className={styles.searchIcon} aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
              <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <input
            id="compare-search"
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Search to set player ${activeSlot === "a" ? "A" : "B"}`}
            className={styles.searchInput}
            autoComplete="off"
          />
          </div>
        </div>

        <div className={styles.filters} role="group" aria-label="Position filter">
          {POS_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className={`${styles.chip} ${posFilter === f ? styles.chipOn : ""}`}
              onClick={() => setPosFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        <p className={styles.hint}>
          {query.length < 2
            ? `Pick a position, then choose from suggestions or search by name or school (2+ letters).`
            : loading
              ? "Searching…"
              : `${filteredResults.length} result${filteredResults.length === 1 ? "" : "s"}`}
        </p>

        {query.length >= 2 && filteredResults.length > 0 ? (
          <div className={styles.results}>
            {filteredResults.map((p) => (
              <button
                key={p.id}
                type="button"
                className={styles.resultRow}
                onClick={() =>
                  p.slug &&
                  assignToSlot(p.slug, p.fullName, p.position, p.school)
                }
                disabled={!p.slug}
              >
                <span>
                  <span className={styles.resultName}>{formatPlayerName(p.fullName)}</span>
                  <span className={styles.resultSub}>
                    {[p.position, p.school, p.status === "historical" ? "Alumni" : "Prospect"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className={styles.resultAdd}>Add {activeSlot.toUpperCase()}</span>
              </button>
            ))}
          </div>
        ) : null}

        {query.length < 2 && filteredSuggestions.length > 0 ? (
          <div className={styles.suggested}>
            <div className={styles.suggestedTitle}>Consensus board</div>
            <div className={styles.suggestedList}>
              {filteredSuggestions.map((p) => (
                <button
                  key={p.slug}
                  type="button"
                  className={styles.suggestedBtn}
                  onClick={() =>
                    assignToSlot(p.slug, p.fullName, p.position, p.school)
                  }
                >
                  {p.consensusRank != null ? `#${p.consensusRank} ` : ""}
                  {formatPlayerName(p.fullName)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}