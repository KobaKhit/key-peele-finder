import sketchesRaw from '../data/sketches.json';
import headshotsRaw from '../data/guest-headshots.json';

export interface GuestEntry {
  name: string;
  appearances: number;
  seasons: number[];
  firstSeason: number;
  headshot?: string;
  sketchIds: string[];
}

const headshots = headshotsRaw as Record<string, { nconst: string; image: string }>;

let _cached: GuestEntry[] | null = null;

export function buildGuestIndex(): GuestEntry[] {
  if (_cached) return _cached;

  const map = new Map<string, { seasons: Set<number>; sketchIds: string[] }>();

  for (const sketch of sketchesRaw as any[]) {
    const all: string[] = [
      ...(sketch.episodeGuests || []),
      ...(sketch.cameos || []),
    ];
    const unique = [...new Set(all.filter(Boolean))] as string[];
    for (const name of unique) {
      if (!map.has(name)) map.set(name, { seasons: new Set(), sketchIds: [] });
      const entry = map.get(name)!;
      entry.seasons.add(sketch.season);
      entry.sketchIds.push(sketch.id);
    }
  }

  _cached = Array.from(map.entries())
    .map(([name, data]) => {
      const seasons = [...data.seasons].sort((a, b) => a - b);
      return {
        name,
        appearances: data.sketchIds.length,
        seasons,
        firstSeason: seasons[0],
        headshot: headshots[name]?.image,
        sketchIds: data.sketchIds,
      };
    })
    .sort((a, b) => b.appearances - a.appearances);

  return _cached;
}
