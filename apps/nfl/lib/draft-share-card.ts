/** Mock draft share card — must stay aligned with API share props. */

const HANDLE_RE = /^[A-Za-z0-9_]{1,20}$/;

export const SHARE_HANDLE_STORAGE_KEY = "fp-nfl-mock-draft-share-handle";

export function sanitizeShareHandle(raw: string): string {
  const s = raw.trim().replace(/^@+/, "");
  if (!s || !HANDLE_RE.test(s)) return "";
  return s;
}

export function mockDraftShareImageUrl(
  draftId: string,
  opts: { format?: "share" | "og"; handle?: string } = {},
): string {
  const base =
    process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
    "http://localhost:8000/api/v1";
  const params = new URLSearchParams();
  params.set("format", opts.format ?? "share");
  const handle = opts.handle ? sanitizeShareHandle(opts.handle) : "";
  if (handle) params.set("handle", handle);
  return `${base}/nfl/mock/${encodeURIComponent(draftId)}/share.png?${params.toString()}`;
}