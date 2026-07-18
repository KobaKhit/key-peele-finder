/**
 * Project 298 sketch embeddings → 2D with UMAP, write src/data/sketch-coords.json.
 * Run once: node scripts/project-embeddings.mjs
 */
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');

const embeddings = JSON.parse(fs.readFileSync(join(root, 'src/data/embeddings.json'), 'utf8'));
const sketches = JSON.parse(fs.readFileSync(join(root, 'src/data/sketches.json'), 'utf8'));

const sketchMap = new Map(sketches.map(s => [s.id, s]));

// Tag priority: prefer more specific tags over generic ones
const GENERIC_TAGS = new Set(['classic', 'satire', 'sports', 'politics']);
const TAG_PRIORITY = ['school', 'music', 'race', 'workplace', 'relationships', 'horror', 'crime', 'food', 'sex', 'travel', 'names', 'absurd', 'police', 'sports', 'politics'];

function dominantTag(sketch) {
  const tags = sketch.tags || [];
  for (const t of TAG_PRIORITY) {
    if (tags.includes(t)) return t;
  }
  return tags.find(t => !GENERIC_TAGS.has(t)) || tags[0] || 'other';
}

const { UMAP } = await import('umap-js');

const vectors = embeddings.map(e => e.float32 ? Array.from(e.float32) : e.vector);

console.log(`Running UMAP on ${vectors.length} × ${vectors[0].length} matrix…`);
const umap = new UMAP({
  nComponents: 2,
  nNeighbors: 15,
  minDist: 0.1,
  spread: 1.0,
  nEpochs: 200,
});
const embedding2d = umap.fit(vectors);

// Normalize to [0,1]
const xs = embedding2d.map(p => p[0]);
const ys = embedding2d.map(p => p[1]);
const minX = Math.min(...xs), maxX = Math.max(...xs);
const minY = Math.min(...ys), maxY = Math.max(...ys);
const norm = (v, mn, mx) => (v - mn) / (mx - mn);

const coords = embeddings.map((e, i) => {
  const sketch = sketchMap.get(e.id);
  if (!sketch) return null;
  return {
    id: e.id,
    slug: sketch.slug,
    title: sketch.title,
    x: parseFloat(norm(embedding2d[i][0], minX, maxX).toFixed(4)),
    y: parseFloat(norm(embedding2d[i][1], minY, maxY).toFixed(4)),
    season: sketch.season,
    tag: dominantTag(sketch),
    viewCount: sketch.viewCount,
    imdbRating: sketch.imdbRating,
    thumbnail: sketch.thumbnail || `https://img.youtube.com/vi/${sketch.youtubeId}/mqdefault.jpg`,
    youtubeId: sketch.youtubeId,
  };
}).filter(Boolean);

const out = join(root, 'src/data/sketch-coords.json');
fs.writeFileSync(out, JSON.stringify(coords, null, 2));
console.log(`Wrote ${coords.length} coords → ${out}`);
