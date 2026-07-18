import { useState, useMemo } from 'react';
import episodesRaw from '../data/episodes.json';
import sketchesRaw from '../data/sketches.json';

interface Episode {
  overall: number;
  season: number;
  inSeason: number;
  title: string;
  airDate: string;
  imdbRating: number | null;
  episodeGuests: string[] | { name: string }[];
  sketchIds: string[];
}

interface Sketch {
  id: string;
  slug: string;
  title: string;
  thumbnail: string;
  season: number;
  episode: number;
}

const episodes = episodesRaw as unknown as Episode[];
const sketchMap = new Map<string, Sketch>(
  (sketchesRaw as any[]).map((s: any) => [s.id, s as Sketch])
);

function guestNames(guests: Episode['episodeGuests']): string[] {
  return (guests || []).map(g =>
    typeof g === 'string' ? g : (g as { name: string }).name
  );
}

const SEASONS = [1, 2, 3, 4, 5];

function ratingColor(r: number | null): string {
  if (r == null) return 'var(--canvas-empty)';
  // 6.0–9.5 → map to red → yellow → green
  const t = Math.max(0, Math.min(1, (r - 6.0) / 3.5));
  if (t < 0.5) {
    // red → yellow
    const u = t * 2;
    const R = 217;
    const G = Math.round(61 + u * (183 - 61));
    const B = Math.round(42 + u * (0 - 42));
    return `rgb(${R},${G},${B})`;
  } else {
    // yellow → green
    const u = (t - 0.5) * 2;
    const R = Math.round(217 + u * (34 - 217));
    const G = Math.round(183 + u * (197 - 183));
    const B = Math.round(0 + u * (94 - 0));
    return `rgb(${R},${G},${B})`;
  }
}

export default function EpisodeHeatmap() {
  const [hovered, setHovered] = useState<Episode | null>(null);

  const maxEps = useMemo(
    () => Math.max(...episodes.map(e => e.inSeason)),
    []
  );

  const bySeasonEp = useMemo(() => {
    const map = new Map<string, Episode>();
    for (const ep of episodes) {
      map.set(`${ep.season}-${ep.inSeason}`, ep);
    }
    return map;
  }, []);

  const hovSketches = useMemo(() => {
    if (!hovered) return [];
    return (hovered.sketchIds || [])
      .map(id => sketchMap.get(id))
      .filter(Boolean)
      .slice(0, 6) as Sketch[];
  }, [hovered]);

  const CELL = 52;
  const LABEL_W = 52;
  const LABEL_H = 28;
  const GAP = 4;
  const totalW = LABEL_W + maxEps * (CELL + GAP);
  const totalH = LABEL_H + SEASONS.length * (CELL + GAP);

  return (
    <div className="w-full overflow-x-auto">
      <div style={{ minWidth: Math.min(totalW, 700) }}>
        {/* Color scale legend */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-3 px-2">
          <span className="font-mono text-[0.6rem] text-smoke">6.0</span>
          <div
            className="h-2 rounded shrink-0"
            style={{
              background: 'linear-gradient(to right, #D93D2A, #E8B23A, #22c55e)',
              width: 160,
            }}
          />
          <span className="font-mono text-[0.6rem] text-smoke">9.5</span>
          <span className="font-mono text-[0.6rem] text-smoke/50 ml-2">IMDb rating per episode</span>
        </div>

        <svg
          viewBox={`0 0 ${totalW} ${totalH}`}
          className="w-full"
          style={{ display: 'block', background: 'var(--canvas)', borderRadius: 8, overflow: 'visible' }}
        >
          {/* Column headers */}
          {Array.from({ length: maxEps }, (_, i) => i + 1).map(epNum => (
            <text
              key={epNum}
              x={LABEL_W + (epNum - 1) * (CELL + GAP) + CELL / 2}
              y={LABEL_H / 2 + 4}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={9}
              fontFamily="IBM Plex Mono, monospace"
              fill="var(--canvas-muted)"
            >
              {epNum}
            </text>
          ))}

          {SEASONS.map((season, si) => (
            <g key={season}>
              {/* Row label */}
              <text
                x={LABEL_W - 8}
                y={LABEL_H + si * (CELL + GAP) + CELL / 2}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={10}
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
                fill="var(--canvas-muted)"
              >
                S{season}
              </text>

              {/* Cells */}
              {Array.from({ length: maxEps }, (_, epIdx) => {
                const epNum = epIdx + 1;
                const ep = bySeasonEp.get(`${season}-${epNum}`);
                const color = ep ? ratingColor(ep.imdbRating) : 'var(--canvas-empty)';
                const isHov = hovered?.overall === ep?.overall;
                const cx = LABEL_W + epIdx * (CELL + GAP);
                const cy = LABEL_H + si * (CELL + GAP);
                return (
                  <g key={epNum}>
                    <rect
                      x={cx}
                      y={cy}
                      width={CELL}
                      height={CELL}
                      rx={4}
                      fill={color}
                      opacity={ep ? (isHov ? 1 : 0.85) : 0.2}
                      stroke={isHov ? '#F5F2EC' : 'transparent'}
                      strokeWidth={2}
                      className={ep ? 'cursor-pointer' : ''}
                      onMouseEnter={() => ep && setHovered(ep)}
                      onMouseLeave={() => setHovered(null)}
                    />
                    {ep?.imdbRating != null && (
                      <text
                        x={cx + CELL / 2}
                        y={cy + CELL / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={11}
                        fontWeight="700"
                        fontFamily="IBM Plex Mono, monospace"
                        fill="rgba(0,0,0,0.7)"
                        className="pointer-events-none select-none"
                      >
                        {ep.imdbRating?.toFixed(1)}
                      </text>
                    )}
                    {!ep && epNum <= 13 && (
                      <text
                        x={cx + CELL / 2}
                        y={cy + CELL / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={9}
                        fontFamily="IBM Plex Mono, monospace"
                        fill="var(--canvas-muted)"
                        className="pointer-events-none select-none"
                      >
                        —
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          ))}
        </svg>

        {/* Hover popover */}
        {hovered && (
          <div className="mt-4 border border-smoke/20 rounded-lg p-4 bg-ink/60 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <div className="flex items-start gap-4 mb-3">
              <div>
                <p className="font-display text-sm text-screen font-bold uppercase">
                  S{hovered.season}E{hovered.inSeason} — {hovered.title}
                </p>
                <p className="font-mono text-[0.6rem] text-smoke mt-1 flex gap-3">
                  {hovered.imdbRating != null && (
                    <span style={{ color: ratingColor(hovered.imdbRating) }}>
                      ★ {hovered.imdbRating.toFixed(1)} IMDb
                    </span>
                  )}
                  <span>{hovered.airDate}</span>
                </p>
                {guestNames(hovered.episodeGuests).length > 0 && (
                  <p className="font-mono text-[0.6rem] text-smoke mt-1">
                    Guests: {guestNames(hovered.episodeGuests).join(', ')}
                  </p>
                )}
              </div>
            </div>
            {hovSketches.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {hovSketches.map(s => (
                  <button
                    key={s.id}
                    className="group text-left"
                    onClick={() => {
                      const nav = (window as any).__kpNav as ((href: string) => void) | undefined;
                      if (nav) nav(`/sketch/${s.slug}`);
                    }}
                  >
                    <img
                      src={s.thumbnail}
                      alt={s.title}
                      className="w-full aspect-video object-cover rounded group-hover:ring-1 ring-gold/60"
                      loading="lazy"
                    />
                    <p className="font-mono text-[0.55rem] text-smoke mt-1 line-clamp-2 group-hover:text-screen transition-colors">
                      {s.title}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
