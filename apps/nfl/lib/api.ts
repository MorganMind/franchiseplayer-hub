import type { PlayerDetail, ProspectSummary } from "./types";
import { sampleBoard, samplePlayer } from "./sample";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: T };
    return (body.data ?? body) as T;
  } catch {
    return null;
  }
}

export async function getProspects(): Promise<ProspectSummary[]> {
  const remote = await fetchJson<ProspectSummary[]>("/nfl/prospects");
  return remote?.length ? remote : sampleBoard();
}

export async function getPlayer(slug: string): Promise<PlayerDetail | null> {
  const remote = await fetchJson<PlayerDetail>(`/nfl/players/${slug}`);
  return remote ?? samplePlayer(slug);
}

export function cardImageUrl(slug: string): string {
  return `${API_BASE}/nfl/players/${slug}/card.png`;
}