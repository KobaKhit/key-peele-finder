# Key & Peele Sketch Finder

Static Astro + React site that catalogs ~300 Key & Peele sketches: search, channel surf, data visualizations, and an AI Sketch Concierge.

**Live:** [keypeele.netlify.app](https://keypeele.netlify.app)

![The Universe — UMAP sketch map colored by season, sized by views](docs/universe-screenshot.png)

## Stack

- **Astro 7** + React islands + Tailwind v4
- **MiniSearch** (keyword) + precomputed **MiniLM** embeddings (semantic)
- **UMAP** 2D projection for the sketch universe (`sketch-coords.json`)
- **Netlify** hosting + serverless Concierge via **OpenRouter**

## Homepage layout

1. Compact split hero
2. **Explore the Data** (`#visualize`) — The Universe, Guest Sky, Hits vs Critics, Season Grid
3. Unseen rack + Channel Surf
4. Sketch Catalog (`#catalog`) with search, filters, and watched dial

Also: `/cameos`, `/sketch/[slug]`. Soft nav keeps the Concierge panel open across pages.

## Commands

| Command | Action |
| :------ | :----- |
| `npm install` | Install deps |
| `npm run dev` | Astro dev server |
| `npm run dev:netlify` | Dev with Netlify functions |
| `npm run build` | Production build → `dist/` |
| `npm run data:enrich` | Rebuild `sketches.json` / `episodes.json` |
| `npm run data:cleanup-meta` | Rebuild tags/characters/vibes (title + blurb only) |
| `npm run data:embed` | Rebuild `embeddings.json` |
| `npm run data:project` | UMAP → `sketch-coords.json` |
| `npm run data:all` | Full local data pipeline |

## Env

Copy `.env.example` if present. Local / Netlify:

- `OPENROUTER_API_KEY` — Concierge (required for chat)
- Optional: YouTube / OMDb keys for local data scripts only

Never commit `.env`.

## Data notes

YouTube channel descriptions append boilerplate naming Wendell, East/West Bowl, and Obama’s Anger Translator. Tag/character matching must use **title + sketch blurb** (before “About Key & Peele”), not the full description — see `scripts/cleanup-metadata.mjs` and `scripts/enrich.mjs`.

After changing tags/characters, run `npm run data:cleanup-meta` then `npm run data:project`.

## Docs

- Full build history / pipeline: [`../key-peele-sketch-finder-build-guide.md`](../key-peele-sketch-finder-build-guide.md)
- Agent notes: `AGENTS.md`
