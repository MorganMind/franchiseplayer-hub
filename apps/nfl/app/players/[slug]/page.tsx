import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import {
  FVGauge,
  FrameGlyph,
  FpShell,
  Monogram,
  ScatterQuadrant,
  ScoreBarList,
} from "@fp/ui";
import { cardImageUrl, getPlayer, getProspects } from "@/lib/api";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  const prospects = await getProspects();
  return prospects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const player = await getPlayer(slug);
  if (!player) return { title: "Player not found" };
  const title = `${player.fullName} — ${player.position} FP Score`;
  const description = `${player.fullName} (${player.school ?? "college"}) — FP Score ${player.fv.projected?.toFixed(1) ?? "—"}, measurables, comps, and film links.`;
  const card = cardImageUrl(slug);
  return {
    title,
    description,
    alternates: { canonical: `/players/${slug}` },
    openGraph: { title, description, images: [{ url: card }] },
    twitter: { card: "summary_large_image", title, description, images: [card] },
  };
}

export default async function PlayerPage({ params }: Props) {
  const { slug } = await params;
  const player = await getPlayer(slug);
  if (!player) notFound();

  const fv = player.fv.projected ?? 0;
  const measRows = player.scores
    .filter((s) => !s.metricKey.startsWith("prod_"))
    .map((s) => ({
      key: s.metricKey,
      label: labelFor(s.metricKey),
      rawDisplay: s.rawValue != null ? String(s.rawValue) : undefined,
      score: s.score,
    }));
  const prodRows = player.scores
    .filter((s) => s.metricKey.startsWith("prod_"))
    .map((s) => ({
      key: s.metricKey,
      label: s.metricKey.replace("prod_", "").replace(/_/g, " "),
      rawDisplay: s.rawValue != null ? String(s.rawValue) : undefined,
      score: s.score,
    }));

  const fieldProspects = (await getProspects()).slice(0, 12).map((p) => ({
    heightIn: p.slug === slug ? player.heightIn ?? 72 : 73,
    weightLb: p.slug === slug ? player.weightLb ?? 205 : 200 + Math.random() * 40,
    athleticScores: [55, 60, 58, 62],
  }));

  const massSpeedPoints = (await getProspects()).map((p) => ({
    x: p.slug === "marcus-ellison" ? 198 : 210,
    y: p.fvProjected ?? 50,
    score: p.fvProjected ?? 50,
    highlight: p.slug === slug,
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: player.fullName,
    jobTitle: `${player.position} — College Football Prospect`,
    affiliation: player.school
      ? { "@type": "CollegeOrUniversity", name: player.school }
      : undefined,
  };

  return (
    <FpShell homeHref="/" nav={<PlayerNav slug={slug} />}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <section className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
        <div className="flex gap-4">
          <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-[var(--fp-border-gold)] bg-[var(--fp-panel)]">
            {player.headshotUrl ? (
              <Image src={player.headshotUrl} alt="" fill className="object-cover" />
            ) : (
              <Monogram name={player.fullName} className="h-full w-full text-lg" />
            )}
          </div>
          <div>
            <h1 className="text-3xl font-bold text-[var(--fp-gold-pale)]">{player.fullName}</h1>
            <p className="mt-1 text-[var(--fp-txt-muted)]">
              {player.position} · {player.school} · {player.classYear}
            </p>
            <p className="mt-2 font-mono text-sm text-[var(--fp-txt-muted)]">
              {player.heightIn ? `${Math.floor(player.heightIn / 12)}'${player.heightIn % 12}"` : "—"} ·{" "}
              {player.weightLb ? `${player.weightLb} lb` : "—"}
            </p>
          </div>
        </div>
        <FVGauge value={fv} />
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <FrameGlyph
          player={{
            name: player.fullName,
            heightIn: player.heightIn ?? 72,
            weightLb: player.weightLb ?? 205,
            athleticScores: [measRows[0]?.score ?? 70, measRows[1]?.score ?? 65, 68, 72],
            fvScore: fv,
          }}
          field={fieldProspects}
        />
        <aside className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
            Closest comps
          </h3>
          <ul className="mt-3 space-y-2">
            {player.comps.map((c) => (
              <li key={c.slug}>
                <Link href={`/players/${c.slug}`} className="text-[var(--fp-gold-bright)] hover:underline">
                  {c.fullName}
                </Link>
                <span className="ml-2 font-mono text-xs text-[var(--fp-txt-muted)]">
                  {c.similarityPct.toFixed(0)}% match
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-[var(--fp-txt-muted)]">
            Model track: projected FV {fv.toFixed(1)}
            {player.fv.realized != null ? ` · realized ${player.fv.realized.toFixed(1)}` : ""}
          </p>
        </aside>
      </section>

      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <ScoreBarList title="Measurables" rows={measRows.length ? measRows : defaultMeas(player)} />
        <ScoreBarList title="FP scores" rows={[{ key: "fv", label: "Franchise Value", score: fv }]} />
      </section>

      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <ScatterQuadrant
          title="Mass × Speed"
          xLabel="Weight"
          yLabel="Speed score"
          points={massSpeedPoints}
        />
        <ScatterQuadrant
          title="Testing × Tape"
          xLabel="Athletic composite"
          yLabel="Production"
          points={massSpeedPoints.map((p) => ({ ...p, x: p.y, y: p.score ?? 50 }))}
        />
      </section>

      {prodRows.length ? (
        <div className="mt-8">
          <ScoreBarList title="College production" rows={prodRows} />
        </div>
      ) : null}

      <section className="mt-8 grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
            Scouting report
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-[var(--fp-txt)]">
            {player.scoutingReport ??
              "Report will populate after the scoring engine and grounded summary job run."}
          </p>
        </article>
        <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
            Film
          </h3>
          <ul className="mt-3 space-y-2">
            {player.highlights.length ? (
              player.highlights.map((h) => (
                <li key={h.url}>
                  <a
                    href={h.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--fp-gold-bright)] hover:underline"
                  >
                    {h.title}
                  </a>
                  <span className="ml-2 text-xs text-[var(--fp-txt-muted)]">{h.duration}</span>
                </li>
              ))
            ) : (
              <li className="text-sm text-[var(--fp-txt-muted)]">No film links yet.</li>
            )}
          </ul>
        </div>
      </section>
    </FpShell>
  );
}

function PlayerNav({ slug }: { slug: string }) {
  return (
    <nav className="flex gap-3 text-sm">
      <Link href="/" className="text-[var(--fp-txt-muted)] hover:text-[var(--fp-gold-bright)]">
        Board
      </Link>
      <Link
        href={`/compare?a=${slug}`}
        className="text-[var(--fp-txt-muted)] hover:text-[var(--fp-gold-bright)]"
      >
        Compare
      </Link>
    </nav>
  );
}

function labelFor(key: string): string {
  const map: Record<string, string> = {
    forty: "40-yard",
    vertical: "Vertical",
    broad: "Broad jump",
    three_cone: "3-cone",
    shuttle: "Shuttle",
    bench: "Bench",
  };
  return map[key] ?? key;
}

function defaultMeas(player: NonNullable<Awaited<ReturnType<typeof getPlayer>>>) {
  return Object.entries(player.measurables).map(([key, val]) => ({
    key,
    label: labelFor(key),
    rawDisplay: String(val),
    score: 70,
  }));
}