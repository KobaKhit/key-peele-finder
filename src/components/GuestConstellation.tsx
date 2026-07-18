import { useState, useMemo, useEffect, useRef } from 'react';
import { buildGuestIndex, type GuestEntry } from '../lib/guests';
import sketchesRaw from '../data/sketches.json';

const SEASON_COLORS: Record<number, string> = {
  1: '#3E63DD',
  2: '#E8B23A',
  3: '#D93D2A',
  4: '#22c55e',
  5: '#a855f7',
};

interface Sketch {
  id: string;
  slug: string;
  title: string;
  thumbnail: string;
  season: number;
  episode: number;
}

const sketchMap = new Map<string, Sketch>(
  (sketchesRaw as any[]).map((s: any) => [s.id, s as Sketch])
);

function initials(name: string) {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

interface GuestNode {
  guest: GuestEntry;
  cx: number;
  cy: number;
  r: number;
  angle: number;
  arc: number;
}

function layoutGuests(guests: GuestEntry[], width: number, height: number): GuestNode[] {
  const cx = width / 2;
  const cy = height / 2;

  const maxR = Math.max(...guests.map(g => g.appearances));
  const nodeR = (g: GuestEntry) => Math.max(12, Math.min(36, (g.appearances / maxR) * 36));

  const byFirstSeason = [1, 2, 3, 4, 5].map(s =>
    guests.filter(g => g.firstSeason === s || (s === 1 && g.firstSeason <= 1))
  );

  const minRadius = 80;
  const radiusStep = Math.min(80, (Math.min(width, height) / 2 - minRadius - 10) / 4);

  const nodes: GuestNode[] = [];
  for (let si = 0; si < 5; si++) {
    const ring = byFirstSeason[si];
    if (!ring.length) continue;
    const orbitR = minRadius + si * radiusStep;
    const arcSpan = (Math.PI * 2 * 0.85);
    const startAngle = -Math.PI / 2 - arcSpan / 2;
    ring.forEach((guest, i) => {
      const angle = startAngle + (i / Math.max(ring.length - 1, 1)) * arcSpan;
      nodes.push({
        guest,
        cx: cx + orbitR * Math.cos(angle),
        cy: cy + orbitR * Math.sin(angle),
        r: nodeR(guest),
        angle,
        arc: orbitR,
      });
    });
  }
  return nodes;
}

export default function GuestConstellation() {
  const guests = useMemo(() => buildGuestIndex().slice(0, 80), []);
  const [selected, setSelected] = useState<GuestEntry | null>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const e = entries[0].contentRect;
      setSize({ w: e.width, h: Math.min(e.width * 0.7, 560) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const nodes = useMemo(() => layoutGuests(guests, size.w, size.h), [guests, size]);

  const selectedSketches = useMemo(() => {
    if (!selected) return [];
    return selected.sketchIds
      .map(id => sketchMap.get(id))
      .filter(Boolean)
      .slice(0, 6) as Sketch[];
  }, [selected]);

  return (
    <div ref={containerRef} className="w-full">
      {/* Season legend */}
      <div className="flex flex-wrap gap-3 mb-3 px-4 justify-center">
        {[1, 2, 3, 4, 5].map(s => (
          <div key={s} className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-full" style={{ background: SEASON_COLORS[s] }} />
            <span className="font-mono text-[0.65rem] text-smoke uppercase tracking-widest">S{s}</span>
          </div>
        ))}
        <span className="font-mono text-[0.6rem] text-smoke/60 ml-3">Size = appearances · Click for sketches</span>
      </div>

      <svg
        width={size.w}
        height={size.h}
        className="block"
        style={{ background: 'var(--canvas)', borderRadius: '8px' }}
      >
        {/* Orbital rings */}
        {[1, 2, 3, 4, 5].map((s, si) => {
          const orbitR = 80 + si * Math.min(80, (Math.min(size.w, size.h) / 2 - 90) / 4);
          return (
            <circle
              key={s}
              cx={size.w / 2}
              cy={size.h / 2}
              r={orbitR}
              fill="none"
              stroke={SEASON_COLORS[s] + '22'}
              strokeWidth={1}
              strokeDasharray="4 6"
            />
          );
        })}

        {/* Guest nodes */}
        {nodes.map(({ guest, cx, cy, r }) => {
          const color = SEASON_COLORS[guest.firstSeason] ?? '#6E6A63';
          const isSelected = selected?.name === guest.name;
          return (
            <g
              key={guest.name}
              onClick={() => setSelected(isSelected ? null : guest)}
              className="cursor-pointer"
              role="button"
              aria-label={guest.name}
            >
              {/* Glow */}
              <circle cx={cx} cy={cy} r={r * 1.6} fill={color + '18'} />
              {/* Ring */}
              <circle
                cx={cx} cy={cy} r={r}
                fill={color + '33'}
                stroke={isSelected ? color : color + '88'}
                strokeWidth={isSelected ? 2 : 1}
              />
              {guest.headshot ? (
                <>
                  <defs>
                    <clipPath id={`clip-${guest.name.replace(/\s/g, '_')}`}>
                      <circle cx={cx} cy={cy} r={r - 1} />
                    </clipPath>
                  </defs>
                  <image
                    href={guest.headshot}
                    x={cx - r + 1}
                    y={cy - r + 1}
                    width={(r - 1) * 2}
                    height={(r - 1) * 2}
                    clipPath={`url(#clip-${guest.name.replace(/\s/g, '_')})`}
                    preserveAspectRatio="xMidYMid slice"
                    className="pointer-events-none"
                  />
                </>
              ) : (
                <text
                  x={cx}
                  y={cy + 1}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={Math.max(8, r * 0.5)}
                  fill={color}
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="700"
                  className="pointer-events-none select-none"
                >
                  {initials(guest.name)}
                </text>
              )}
              {/* Name label for larger nodes */}
              {r >= 20 && (
                <text
                  x={cx}
                  y={cy + r + 10}
                  textAnchor="middle"
                  fontSize={8}
                  fill={color + 'aa'}
                  fontFamily="IBM Plex Mono, monospace"
                  className="pointer-events-none select-none"
                >
                  {guest.name.split(' ').pop()}
                </text>
              )}
            </g>
          );
        })}

        {/* Center star */}
        <circle cx={size.w / 2} cy={size.h / 2} r={4} fill="#E8B23A" />
        <circle cx={size.w / 2} cy={size.h / 2} r={10} fill="#E8B23A22" />
      </svg>

      {/* Detail strip */}
      {selected && (
        <div className="mt-4 px-4 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <div className="border border-smoke/20 rounded-lg p-4 bg-ink/60">
            <div className="flex items-center gap-3 mb-3">
              {selected.headshot && (
                <img
                  src={selected.headshot}
                  alt={selected.name}
                  className="w-10 h-10 rounded-full object-cover border border-smoke/30"
                />
              )}
              <div>
                <p className="font-display text-sm text-screen font-bold uppercase">{selected.name}</p>
                <p className="font-mono text-[0.6rem] text-smoke">
                  {selected.appearances} sketch{selected.appearances > 1 ? 'es' : ''} &nbsp;·&nbsp;
                  Seasons {selected.seasons.join(', ')}
                </p>
              </div>
              <button
                className="ml-auto text-smoke hover:text-screen font-mono text-xs"
                onClick={() => setSelected(null)}
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {selectedSketches.map(s => (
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
          </div>
        </div>
      )}
    </div>
  );
}
