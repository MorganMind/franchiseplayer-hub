const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "https://api.franchiseplayer.app/api/v1";

export type FacesLanding = {
  headline?: string;
  shareCopy: string;
  flagship: {
    id: string;
    beforeUrl: string;
    afterUrl?: string;
  };
  curated: { id: string; beforeUrl: string; afterUrl?: string; isTeaser?: boolean }[];
};

export async function fetchFacesLanding(): Promise<FacesLanding | null> {
  try {
    const res = await fetch(`${API_BASE}/faces`, { next: { revalidate: 300 } });
    if (!res.ok) return null;
    const body = await res.json();
    return body.data as FacesLanding;
  } catch {
    return null;
  }
}

export function faceBeforeUrl(id: string): string {
  return `${API_BASE}/faces/${id}/before`;
}