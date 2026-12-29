import Link from "next/link";
import { FpShell } from "@fp/ui";
import { getProspects } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function BigBoardPage() {
  const prospects = await getProspects();

  return (
    <FpShell
      nav={
        <nav className="flex gap-4 text-sm text-[var(--fp-txt-muted)]">
          <Link href="/mock-draft" className="hover:text-[var(--fp-gold-bright)]">
            Mock draft
          </Link>
          <Link href="/compare" className="hover:text-[var(--fp-gold-bright)]">
            Compare
          </Link>
        </nav>
      }
    >
      <BoardHeader />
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
    </FpShell>
  );
}

function BoardHeader() {
  return (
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
  );
}