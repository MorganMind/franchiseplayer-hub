# franchiseplayer-hub

Public SSR web monorepo for **Franchise Player** growth surfaces:

| App | Route | Port (dev) |
|-----|-------|------------|
| `@fp/nfl` | `franchiseplayer.app/nfl` | 3001 |
| `@fp/faces` | `franchiseplayer.app/faces` | 3002 |

Shared **black + gold** design system and chart components live in `packages/ui` (`@fp/ui`).

## Stack

- Turborepo + pnpm
- Next.js 15 (App Router, SSR/SSG)
- FastAPI backend: [franchise-player-api](https://github.com/MorganMind/franchise-player-api) (`/api/v1/nfl/*`, existing `/faces`)

## Dev

```bash
corepack enable
pnpm install
pnpm dev          # both apps
pnpm dev:nfl      # http://localhost:3001/nfl
pnpm dev:faces    # http://localhost:3002/faces
```

Set `NEXT_PUBLIC_FP_API_URL=http://localhost:8000/api/v1` when pointing at a local API.

## Backend (owner)

1. Apply migration `0123_nfl_draft_intelligence.sql` on Supabase/Postgres.
2. `python scripts/seed_nfl_sample_class.py` from `franchise-player-api`.
3. `POST /api/v1/nfl/admin/run-scoring` after bulk imports (gate with service key in prod).

## Deploy / routing (v1 defaults)

- **NFL mock draft:** 7 rounds, **snake** order by `draft_order_slot`, **no AI trades** in v1.
- **OG cards:** `GET /api/v1/nfl/players/{slug}/card.png` (Pillow render + cache table).
- **Realized FV:** same 0–100 curve as Madden `compute_fvar` in `app/services/player_valuation.py`.
- **Production routing:** reverse-proxy `franchiseplayer.app/nfl` → NFL app, `/faces` → Faces app (Vercel rewrites or Cloudflare Workers).

## Mockups

Attach `fp_*.html` visual sources to the repo `docs/mockups/` when available; charts in `@fp/ui` should be diffed against those files, not re-invented.

## Umbrella

Madden/CFB Flutter app remains the signed-in product; this hub is the SEO + social unfurl layer. Wire the Flutter home shell to link out to `/nfl` and `/faces` on the marketing domain when ready.