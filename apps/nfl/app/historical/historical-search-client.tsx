"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import type { HistoricalPlayerSummary } from "@/lib/historical";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

export function HistoricalSearchClient() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<HistoricalPlayerSummary[]>([]);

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
        `${API_BASE}/nfl/historical/search?q=${encodeURIComponent(q)}`,
      );
      if (!res.ok) throw new Error("Search failed");
      const body = (await res.json()) as { data?: HistoricalPlayerSummary[] };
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

  const openPlayer = useCallback(
    async (id: string) => {
      setOpeningId(id);
      try {
        const res = await fetch(`${API_BASE}/nfl/players/id/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error("not found");
        const body = (await res.json()) as { data?: { slug?: string } };
        const slug = body.data?.slug;
        if (!slug) throw new Error("no slug");
        router.push(`/players/${slug}`);
      } catch {
        setError("Could not open that player profile.");
      } finally {
        setOpeningId(null);
      }
    },
    [router],
  );

  return (
    <div className="mx-auto max-w-xl">
      <label className="block">
        <span className="sr-only">Search players</span>
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Name or school"
          className="w-full rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] px-4 py-3 text-[var(--fp-txt)] placeholder:text-[var(--fp-txt-faint)] focus:border-[var(--fp-gold-muted)] focus:outline-none"
          autoFocus
        />
      </label>
      <p className="mt-2 text-xs text-[var(--fp-txt-muted)]">
        {query.length < 2
          ? "Enter at least 2 characters."
          : "Historical combine players (2000+)."}
      </p>

      {loading && <p className="mt-6 text-sm text-[var(--fp-txt-muted)]">Searching…</p>}
      {error && <p className="mt-6 text-sm text-red-400">{error}</p>}

      {!loading && query.length >= 2 && !error && results.length === 0 && (
        <p className="mt-6 text-sm text-[var(--fp-txt-muted)]">No players match.</p>
      )}

      <ul className="mt-6 divide-y divide-[var(--fp-border)] rounded-xl border border-[var(--fp-border)]">
        {results.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => void openPlayer(p.id)}
              disabled={openingId === p.id}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--fp-panel)] disabled:opacity-60"
            >
              <span>
                <span className="block font-semibold text-[var(--fp-txt)]">{p.fullName}</span>
                <span className="text-sm text-[var(--fp-txt-muted)]">
                  {[p.position, p.school].filter(Boolean).join(" · ") || "—"}
                </span>
              </span>
              <span className="text-[var(--fp-txt-faint)]">→</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}