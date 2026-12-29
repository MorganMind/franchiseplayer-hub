import { FpShell } from "@fp/ui";
import { getProspects } from "@/lib/api";
import { MockDraftClient } from "./mock-draft-client";

const FALLBACK_TEAMS = [
  {
    id: "chi",
    abbr: "CHI",
    name: "Chicago Bears",
    draftOrderSlot: 1,
    needs: [
      { positionGroup: "QB", needScore: 78 },
      { positionGroup: "WR", needScore: 52 },
    ],
  },
  {
    id: "nyj",
    abbr: "NYJ",
    name: "New York Jets",
    draftOrderSlot: 10,
    needs: [
      { positionGroup: "EDGE", needScore: 64 },
      { positionGroup: "QB", needScore: 45 },
    ],
  },
];

export default async function MockDraftPage() {
  const prospects = await getProspects();
  let teams = FALLBACK_TEAMS;
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_FP_API_URL ?? "http://localhost:8000/api/v1"}/nfl/teams`,
      { next: { revalidate: 120 } },
    );
    if (res.ok) {
      const body = await res.json();
      if (body.data?.length) teams = body.data;
    }
  } catch {
    /* sample teams */
  }

  return (
    <FpShell homeHref="/">
      <h1 className="text-2xl font-bold text-[var(--fp-gold-pale)]">Mock draft</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--fp-txt-muted)]">
        Seven-round simulator — you control one team, AI picks need-weighted best available off
        seeded NFL rosters. Snake order follows draft slot (baseline v1).
      </p>
      <MockDraftClient prospects={prospects} teams={teams} />
    </FpShell>
  );
}