import { redirect, notFound } from "next/navigation";

import { resolvePlayerSlug } from "@/lib/api";

type Props = { params: Promise<{ id: string }> };

export default async function HistoricalIdRedirect({ params }: Props) {
  const { id } = await params;
  const slug = await resolvePlayerSlug(id);
  if (!slug) notFound();
  redirect(`/players/${slug}`);
}