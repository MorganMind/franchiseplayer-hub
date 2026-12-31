import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import {
  FVGauge,
  MassSpeedScatter,
  PlayerSection,
  PlayerSilhouette,
  ScoreBarTable,
  TestingTapeScatter,
} from "@fp/ui";
import { cardImageUrl, getPlayer, getProspects } from "@/lib/api";
import {
  frameChartForPosition,
  massSpeedChartForPosition,
} from "@/lib/frameByPosition";
import { FrameAthleticismSection } from "./frame-athleticism-section";
import {
  athleticRadar,
  compItems,
  formatHeight,
  heroMeas,
  measScoreRows,
  prodScoreRows,
  scoutingBody,
} from "@/lib/playerDisplay";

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
  const description = `${player.fullName} (${player.school ?? "college"}) — FP Score ${player.fv.projected?.toFixed(1) ?? "—"}.`;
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

  const fv = player.fv.projected ?? (slug === "marcus-ellison" ? 91 : 0);
  const measRows = measScoreRows(player);
  const prodRows = prodScoreRows(player);
  const comps = compItems(player);
  const radar = athleticRadar(player, measRows);
  const pg = player.positionGroup ?? player.position ?? "DB";
  const forty = player.measurables.forty ?? (slug === "marcus-ellison" ? 4.49 : 4.7);
  const weight =
    player.weightLb ??
    (pg === "QB" ? 221 : pg === "OT" || pg === "IOL" || pg === "OL" || pg === "IDL" ? 300 : pg === "CB" || pg === "S" || pg === "DB" ? 195 : 235);
  const heightIn =
    player.heightIn ??
    (pg === "QB" ? 75 : pg === "OT" || pg === "IOL" || pg === "OL" || pg === "TE" ? 77 : pg === "RB" ? 70 : 72);
  const frameChart = frameChartForPosition(pg, heightIn, weight);
  const massSpeedChart = massSpeedChartForPosition(pg, weight, forty);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: player.fullName,
    jobTitle: `${player.position} — College Football Prospect`,
  };

  return (
    <div className="min-h-screen bg-[var(--fp-page-bg)] px-5 py-7 pb-[90px] antialiased">
      <div className="mb-4 flex gap-4 text-sm">
        <Link href="/" className="text-[var(--fp-txt-faint)] hover:text-[var(--fp-gold-bright)]">
          ← Big board
        </Link>
        <Link
          href={`/compare?a=${slug}`}
          className="text-[var(--fp-txt-faint)] hover:text-[var(--fp-gold-bright)]"
        >
          Compare
        </Link>
      </div>

      <div className="mx-auto max-w-[940px] overflow-hidden rounded-[22px] border border-[var(--fp-line)] bg-[var(--fp-panel)]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />

        {/* HERO */}
        <div className="relative grid grid-cols-1 items-center gap-[26px] overflow-hidden px-8 py-7 max-[720px]:grid-cols-1 md:grid-cols-[176px_1fr_auto]">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_70%_at_82%_-10%,rgba(201,168,76,0.1),transparent_55%)]"
            aria-hidden
          />
          <div className="relative z-[2] w-[176px] max-[720px]:w-full">
            {player.headshotUrl ? (
              <div className="relative aspect-[4/5] overflow-hidden rounded-[14px] border border-[var(--fp-border-gold)]">
                <Image src={player.headshotUrl} alt="" fill className="object-cover" />
              </div>
            ) : (
              <PlayerSilhouette positionLabel={player.position} />
            )}
          </div>
          <div className="relative z-[2]">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fp-gold-tint)]">
              {player.draftYear ?? 2026} Draft · Projected R1
            </p>
            <h1 className="mb-1.5 mt-2.5 text-[34px] font-black leading-none tracking-[-0.03em]">
              {player.fullName}
            </h1>
            <p className="text-[13.5px] font-medium text-[var(--fp-txt-dim)]">
              <b className="text-[var(--fp-txt)]">{player.position}</b> · {player.school} ·{" "}
              {player.classYear} · {formatHeight(heightIn)} · {weight} lbs
            </p>
            <div className="mt-4 flex flex-wrap gap-[18px]">
              {heroMeas(player).map((m) => (
                <div key={m.l}>
                  <div className="font-mono text-base font-extrabold">{m.v}</div>
                  <div className="mt-0.5 text-[8.5px] font-bold uppercase tracking-[0.08em] text-[var(--fp-txt-faint)]">
                    {m.l}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="relative z-[2]">
            <FVGauge
              value={fv}
              tag="Projected FV"
              percentileLine={`${Math.round(fv)}th percentile · ${player.positionGroup}`}
            />
            {player.status === "historical" && player.fv.realized != null ? (
              <p className="mt-2 text-center font-mono text-[10px] text-[var(--fp-txt-faint)]">
                Realized FV {player.fv.realized.toFixed(1)} · NFL outcomes
              </p>
            ) : null}
          </div>
        </div>

        <PlayerSection title="Frame × Athleticism">
          <FrameAthleticismSection
            heightIn={heightIn}
            weightLb={weight}
            radar={radar}
            frameChart={frameChart}
            comps={comps}
            caption={
              slug === "marcus-ellison"
                ? "A 254-pound edge testing like a 230-pounder — the rare part is the combination, not any one number."
                : undefined
            }
          />
        </PlayerSection>

        <PlayerSection
          title="Measurables → FP scores"
          subtitle="Every combine number converted to a 0–100 score vs position. The raw time is for the purists; the score is the read."
        >
          <ScoreBarTable rows={measRows} />
        </PlayerSection>

        <PlayerSection
          title="Where he lands in the class"
          subtitle={`Every ${pg} as a dot. The whole field is the context — the outlier is just the one in the corner.`}
        >
          <div className="grid gap-[18px] max-[720px]:grid-cols-1 md:grid-cols-2">
            <ScatterCard
              title="Mass × Speed"
              sub="Heavy and fast — the momentum corner few reach."
            >
              <MassSpeedScatter
                highlightName={player.fullName}
                weightLb={weight}
                forty={forty}
                {...massSpeedChart}
              />
            </ScatterCard>
            <ScatterCard
              title="Testing × Tape"
              sub="Athleticism against production. Does the workout show up in games?"
            >
              <TestingTapeScatter
                highlightName={player.fullName}
                athleticism={radar[0] ?? 88}
                production={prodRows[0]?.score ?? 94}
              />
            </ScatterCard>
          </div>
          <p className="mt-2.5 font-mono text-[8px] uppercase tracking-[0.08em] text-[#4a4740]">
            Sample field · illustrative
          </p>
        </PlayerSection>

        <PlayerSection
          title="College production — percentile vs position"
          subtitle="The tape side of the FP Score. Testing gets you drafted; this is what he actually did."
        >
          <ScoreBarTable rows={prodRows} showHeader={prodRows.length > 0} />
        </PlayerSection>

        <PlayerSection title="">
          <div className="grid items-start gap-9 max-[720px]:grid-cols-1 md:grid-cols-[1fr_290px]">
            <div>
              <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fp-txt-faint)]">
                Scouting report
              </p>
              <div className="max-w-[66ch] text-sm leading-[1.7] text-[var(--fp-txt)]">
                {player.scoutingReport ? (
                  <p className="mb-3 inline-flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-[var(--fp-gold-muted)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--fp-gold-bright)]" />
                    Scouting summary
                  </p>
                ) : null}
                <p>
                  {slug === "marcus-ellison" ? (
                    <>
                      A <b className="font-bold text-[var(--fp-gold-tint)]">rare size-speed edge</b> with a
                      first-step that shows up on tape as easily as in testing. Wins the corner with burst
                      and bend, converts speed-to-power against tackles who overset, and the production
                      matches the traits —{" "}
                      <b className="font-bold text-[var(--fp-gold-tint)]">14.5 sacks and 19 TFL</b> as a
                      junior against SEC lines. Hand usage and counter rush are still developing; can be
                      neutralized by quick game and gets washed out of some run fits. Projects as a{" "}
                      <b className="font-bold text-[var(--fp-gold-tint)]">
                        Week-1 starting edge with Pro-Bowl upside
                      </b>{" "}
                      if the pass-rush plan matures. The profile — frame, explosion, and production
                      together — is the part that&apos;s hard to find.
                    </>
                  ) : (
                    scoutingBody(player)
                  )}
                </p>
              </div>
            </div>
            <div>
              <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fp-txt-faint)]">
                Film
              </p>
              <p className="mb-4 text-xs text-[var(--fp-txt-faint)]">
                Opens on the source — nothing hosted here.
              </p>
              <div className="flex flex-col gap-2">
                {(player.highlights.length
                  ? player.highlights
                  : slug === "marcus-ellison"
                    ? [
                        { title: "2025 Season Highlights", url: "#", source: "youtube", duration: "8:42" },
                        { title: "vs Alabama — 3 sacks", url: "#", source: "youtube", duration: "4:10" },
                        { title: "Pass-rush reel", url: "#", source: "youtube", duration: "6:05" },
                      ]
                    : []
                ).map((h) => (
                  <a
                    key={h.title}
                    href={h.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 rounded-[11px] border border-[var(--fp-line-2)] bg-[var(--fp-panel-2)] px-3.5 py-2.5 text-[var(--fp-txt)] transition-colors hover:border-[var(--fp-gold-muted)]"
                  >
                    <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-[var(--fp-grad-gold)] text-[11px] text-[#100d06]">
                      ▶
                    </span>
                    <span>
                      <span className="block text-[12.5px] font-bold">{h.title}</span>
                      <span className="mt-px block font-mono text-[9px] text-[var(--fp-txt-faint)]">
                        {h.source ?? "youtube"} · {h.duration}
                      </span>
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </PlayerSection>
      </div>

      <footer className="mx-auto mt-8 max-w-[940px] text-center text-xs text-[var(--fp-txt-faint)]">
        Independent fan/education site — not affiliated with or endorsed by the NFL, NCAA, or any
        league.
      </footer>
    </div>
  );
}

function ScatterCard({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-0.5 text-[13px] font-extrabold">{title}</p>
      <p className="mb-1.5 text-[11px] leading-snug text-[var(--fp-txt-faint)]">{sub}</p>
      {children}
    </div>
  );
}
