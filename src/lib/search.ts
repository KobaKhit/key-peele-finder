import MiniSearch from 'minisearch';
import type { Sketch } from './types';

let index: MiniSearch<Sketch> | null = null;

export function buildIndex(sketches: Sketch[]): MiniSearch<Sketch> {
  if (index && sketches.length === 0) return index;

  index = new MiniSearch<Sketch>({
    fields: [
      'title',
      'description',
      'characters',
      'cameos',
      'tags',
      'vibes',
      'transcript',
      'quoteSnippets',
      'episodeTitle',
    ],
    storeFields: ['id', 'title', 'slug', 'season', 'episode', 'youtubeId', 'thumbnail', 'durationSeconds', 'characters', 'cameos', 'tags', 'vibes', 'airDate', 'episodeTitle', 'description', 'viewCount'],
    searchOptions: {
      boost: { title: 3, characters: 2, quoteSnippets: 2, tags: 1.5, vibes: 1.5 },
      fuzzy: 0.2,
      prefix: true,
    },
    extractField: (doc, fieldName) => {
      const val = (doc as Record<string, unknown>)[fieldName];
      if (Array.isArray(val)) return val.join(' ');
      return val as string ?? '';
    },
  });

  index.addAll(sketches);
  return index;
}

export function search(query: string, sketches: Sketch[]): Sketch[] {
  const idx = buildIndex(sketches);
  const results = idx.search(query, { combineWith: 'OR' });
  const idSet = new Map(sketches.map((s) => [s.id, s]));
  return results.map((r) => idSet.get(r.id)).filter(Boolean) as Sketch[];
}

export function filterByVibe(sketches: Sketch[], vibe: string): Sketch[] {
  return sketches.filter((s) => s.vibes?.includes(vibe));
}
