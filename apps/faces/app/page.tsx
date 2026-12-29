import Link from "next/link";
import Image from "next/image";
import { FpShell } from "@fp/ui";
import { faceBeforeUrl, fetchFacesLanding } from "@/lib/faces-api";

export const dynamic = "force-dynamic";

export default async function FacesLandingPage() {
  const landing = await fetchFacesLanding();
  const shareCopy = landing?.shareCopy ?? "Bring them into your league.";
  const flagshipId = landing?.flagship?.id ?? "demo";
  const before = landing?.flagship?.beforeUrl ?? faceBeforeUrl(flagshipId);
  const curated = landing?.curated?.slice(0, 6) ?? [];

  return (
    <FpShell homeHref="/">
      <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
        <div>
          <h1 className="text-4xl font-black tracking-tight text-[var(--fp-gold-pale)] lg:text-5xl">
            Every generic model, made real.
          </h1>
          <p className="mt-4 text-lg text-[var(--fp-txt-muted)]">
            The same Madden faces — rebuilt so your league looks like a league.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="https://f.franchiseplayer.app/onboarding"
              className="rounded-lg bg-[var(--fp-gold)] px-5 py-2.5 text-sm font-bold text-[var(--fp-bg)]"
            >
              Create your franchise
            </Link>
            <Link href="/all" className="px-3 py-2 text-sm font-semibold text-[var(--fp-gold-bright)]">
              See all →
            </Link>
          </div>
        </div>
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[var(--fp-border-gold)]">
          <Image src={before} alt="Flagship face before" fill className="object-cover" unoptimized />
        </div>
      </div>

      <section className="mt-16">
        <h2 className="text-2xl font-bold">Made real</h2>
        <p className="text-[var(--fp-txt-muted)]">Twenty faces. Same player, new look.</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {curated.map((pair, i) => (
            <div
              key={pair.id}
              className="relative h-56 overflow-hidden rounded-xl border border-[var(--fp-border)]"
            >
              <Image
                src={pair.beforeUrl}
                alt={`Face ${i + 1}`}
                fill
                className="object-cover"
                unoptimized
              />
            </div>
          ))}
        </div>
      </section>

      <p className="mt-16 text-center text-xl font-bold">{shareCopy}</p>
      <div className="mt-4 flex justify-center">
        <Link
          href="https://f.franchiseplayer.app/onboarding"
          className="rounded-lg bg-[var(--fp-gold)] px-5 py-2.5 text-sm font-bold text-[var(--fp-bg)]"
        >
          Create your franchise
        </Link>
      </div>
    </FpShell>
  );
}