"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FpPageLoader } from "@/components/fp-page-loader";
import { fetchProspectsClient } from "@/lib/api-client";
import type { ProspectSummary } from "@/lib/types";

export function BigBoardClient() {
  const [prospects, setProspects] = useState<ProspectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const rows = await fetchProspectsClient();
    setProspects(rows);
    if (rows.length === 0) {
      setError("Could not load the big board right now.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-7 py-4">
        <FpPageLoader variant="board" caption="Big board" sub="2026 draft class" inline />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-7 py-8">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--fp-gold-muted)]">
          2026 draft class
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--fp-gold-pale)]">
          Big board
        </h1>
        <p className="mt-2 max-w-2xl text-[var(--fp-txt-muted)]">
          Sortable prospect board ranked by FP Score (Franchise Value). Tap a name for measurables,
          comps, and share cards.
        </p>
      </div>
      {error ? (
        <LoadErrorPanel message={error} onRetry={load} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--fp-border)]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-[var(--fp-panel)] text-xs uppercase tracking-wide text-[var(--fp-gold-muted)]">
              <tr>
                <th className="px-4 py-3">FP</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Pos</th>
                <th className="px-4 py-3">School</th>
                <th className="px-4 py-3">Class</th>
              </tr>
            </thead>
            <tbody>
              {prospects.map((p) => (
                <tr
                  key={p.slug}
                  className="border-t border-[var(--fp-border)] hover:bg-[var(--fp-panel)]"
                >
                  <td className="px-4 py-3 font-mono font-semibold text-[var(--fp-gold-bright)]">
                    {p.fvProjected?.toFixed(1) ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/players/${p.slug}`}
                      className="font-medium text-[var(--fp-txt)] hover:text-[var(--fp-gold-bright)]"
                    >
                      {p.fullName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-[var(--fp-txt-muted)]">{p.position}</td>
                  <td className="px-4 py-3">{p.school ?? "—"}</td>
                  <td className="px-4 py-3 text-[var(--fp-txt-muted)]">{p.classYear ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function LoadErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-6">
      <p className="text-sm text-[var(--fp-txt-muted)]">{message}</p>
      <button
        type="button"
        className="mt-3 text-sm font-semibold text-[var(--fp-gold-bright)]"
        onClick={() => void onRetry()}
      >
        Retry
      </button>
    </div>
  );
}