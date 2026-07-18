# Key & Peele Sketch Finder — Claude / agent entrypoint

**Canonical project guide:** [AGENTS.md](./AGENTS.md) (structure, data pipeline, Concierge, homepage order, do/don’t).

This file exists so Claude Code picks up agent instructions; keep it short and point here.

## Quick map

| Path | Role |
| --- | --- |
| `src/pages/index.astro` | Homepage: hero → Explore the Data → Unseen/Surf → Catalog |
| `src/pages/sketch/[slug].astro` | Sketch detail + LiteYouTube |
| `src/pages/cameos.astro` | Guest wall |
| `src/pages/api/concierge.ts` | Dev/adapter Concierge API |
| `netlify/functions/concierge.mjs` | Production Concierge |
| `src/components/VisualizationTabs.tsx` | Viz shell (Universe, Guest Sky, Hits vs Critics, Season Grid) |
| `src/components/Concierge.tsx` | Chat FAB (persists across soft nav) |
| `src/data/*.json` | Committed datasets (regenerate via `scripts/` + `npm run data:*`) |
| `src/layouts/Base.astro` | Shell, theme, ClientRouter, Concierge mount |
| `src/styles/global.css` | Tokens, themes, player CSS |
| `scripts/enrich.mjs` / `cleanup-metadata.mjs` | Tag/character attach — **title + blurb only** |

## Non-negotiables

- Concierge: **OpenRouter** (`OPENROUTER_API_KEY`), not Anthropic direct.
- After changing tags/characters: `npm run data:cleanup-meta` && `npm run data:project`.
- Never match metadata against full YouTube channel boilerplate.

## Dev

```
astro dev --background
```

For Concierge locally: `npm run dev:netlify`.

Astro docs: https://docs.astro.build
