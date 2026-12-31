"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { PlayerSearchResult } from "@/lib/api";
import { playerProfileRoute } from "@/lib/paths";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

export function PlayerSearchClient({
  statusFilter,
  hint,
}: {
  statusFilter?: "historical" | "prospect" | "nfl_roster";
  hint?: string;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PlayerSearchResult[]>([]);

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
      const statusParam = statusFilter ? `&status=${statusFilter}` : "";
      const res = await fetch(
        `${API_BASE}/nfl/players/search?q=${encodeURIComponent(q)}${statusParam}`,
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
  }, [statusFilter]);

  useEffect(() => {
    void runSearch(query);
  }, [query, runSearch]);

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
        {query.length < 2 ? "Enter at least 2 characters." : (hint ?? "Prospects and alumni on one scale.")}
      </p>

      {loading && <p className="mt-6 text-sm text-[var(--fp-txt-muted)]">Searching…</p>}
      {error && <p className="mt-6 text-sm text-red-400">{error}</p>}

      {!loading && query.length >= 2 && !error && results.length === 0 && (
        <p className="mt-6 text-sm text-[var(--fp-txt-muted)]">No players match.</p>
      )}

      <ul className="mt-6 divide-y divide-[var(--fp-border)] rounded-xl border border-[var(--fp-border)]">
        {results.map((p) => (
          <li key={p.id}>
            <Link
              href={p.slug ? playerProfileRoute(p.slug) : "#"}
              className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--fp-panel)]"
            >
              <span>
                <span className="block font-semibold text-[var(--fp-txt)]">{p.fullName}</span>
                <span className="text-sm text-[var(--fp-txt-muted)]">
                  {[p.position, p.school, p.status === "historical" ? "Alumni" : null]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </span>
              </span>
              <span className="text-[var(--fp-txt-faint)]">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}