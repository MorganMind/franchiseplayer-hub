import type { MetadataRoute } from "next";
import { getProspects } from "@/lib/api";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://franchiseplayer.app";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const prospects = await getProspects();
  const base = `${site}/nfl`;
  return [
    { url: `${base}`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/mock-draft`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/compare`, changeFrequency: "weekly", priority: 0.7 },
    ...prospects.map((p) => ({
      url: `${base}/players/${p.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
  ];
}