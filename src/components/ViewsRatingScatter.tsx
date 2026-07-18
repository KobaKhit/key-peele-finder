import { useMemo, useState } from 'react';
import coordsRaw from '../data/sketch-coords.json';

interface SketchCoord {
  id: string;
  slug: string;
  title: string;
  x: number;
  y: number;
  season: number;
  tag: string;
  viewCount: number;
  imdbRating: number | null;
  thumbnail: string;
  youtubeId: string;
}

const coords = (coordsRaw as SketchCoord[]).filter(
  s => s.viewCount > 0 && s.imdbRating != null
);

const SEASON_COLORS: Record<number, string> = {
  1: '#3E63DD',
  2: '#E8B23A',
  3: '#D93D2A',
  4: '#22c55e',
  5: '#a855f7',
};

const QUADRANT_LABELS = [
  { id: 'tl', label: 'Critic Darlings', sub: 'Low views, loved by critics', corner: 'tl' as const },
  { id: 'tr', label: 'Viral Classics', sub: 'Massive views & great ratings', corner: 'tr' as const },
  { id: 'bl', label: 'Quiet Gems', sub: 'Underrated & underseen', corner: 'bl' as const },
  { id: 'br', label: 'Loud & Meh', sub: 'Popular but polarizing', corner: 'br' as const },
];

const PAD = { left: 56, right: 20, top: 20, bottom: 44 };

export default function ViewsRatingScatter() {
  const [hovered, setHovered] = useState<SketchCoord | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  const width = 800;
  const height = 480;
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;

  const { logMin, logMax, ratingMin, ratingMax, medLog, medRating } = useMemo(() => {
    const logs = coords.map(s => Math.log10(s.viewCount));
    const ratings = coords.map(s => s.imdbRating!);
    logs.sort((a, b) => a - b);
    ratings.sort((a, b) => a - b);
    const mid = (arr: number[]) => arr[Math.floor(arr.length / 2)];
    return {
      logMin: Math.min(...logs),
      logMax: Math.max(...logs),
      ratingMin: Math.min(...ratings),
      ratingMax: Math.max(...ratings),
      medLog: mid(logs),
      medRating: mid(ratings),
    };
  }, []);

  function toX(viewCount: number) {
    return PAD.left + ((Math.log10(viewCount) - logMin) / (logMax - logMin)) * plotW;
  }
  function toY(rating: number) {
    return PAD.top + (1 - (rating - ratingMin) / (ratingMax - ratingMin)) * plotH;
  }

  const medX = toX(Math.pow(10, medLog));
  const medY = toY(medRating);

  const xTicks = useMemo(() => {
    const ticks = [];
    for (let v = Math.ceil(logMin); v <= logMax; v++) {
      ticks.push({ val: v, x: toX(Math.pow(10, v)) });
    }
    return ticks;
  }, [logMin, logMax]);

  return (
    <div className="w-full overflow-x-auto">
      <div className="relative" style={{ minWidth: 540 }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          style={{ background: 'var(--canvas)', borderRadius: 8, display: 'block' }}
        >
          {/* Quadrant shading */}
          <rect x={PAD.left} y={PAD.top} width={medX - PAD.left} height={medY - PAD.top} fill="#3E63DD08" />
          <rect x={medX} y={PAD.top} width={PAD.left + plotW - medX} height={medY - PAD.top} fill="#22c55e08" />
          <rect x={PAD.left} y={medY} width={medX - PAD.left} height={PAD.top + plotH - medY} fill="#E8B23A08" />
          <rect x={medX} y={medY} width={PAD.left + plotW - medX} height={PAD.top + plotH - medY} fill="#D93D2A08" />

          {/* Median lines */}
          <line x1={medX} y1={PAD.top} x2={medX} y2={PAD.top + plotH} stroke="var(--canvas-muted)" strokeOpacity={0.35} strokeWidth={1} strokeDasharray="4 4" />
          <line x1={PAD.left} y1={medY} x2={PAD.left + plotW} y2={medY} stroke="var(--canvas-muted)" strokeOpacity={0.35} strokeWidth={1} strokeDasharray="4 4" />

          {/* Axis ticks */}
          {xTicks.map(t => (
            <g key={t.val}>
              <line x1={t.x} y1={PAD.top + plotH} x2={t.x} y2={PAD.top + plotH + 4} stroke="var(--canvas-muted)" strokeWidth={1} />
              <text
                x={t.x}
                y={PAD.top + plotH + 14}
                textAnchor="middle"
                fontSize={9}
                fontFamily="IBM Plex Mono, monospace"
                fill="var(--canvas-muted)"
              >
                {t.val >= 6
                  ? `${Math.pow(10, t.val) / 1_000_000}M`
                  : `${Math.pow(10, t.val) / 1_000}K`}
              </text>
            </g>
          ))}
          {/* X axis label */}
          <text
            x={PAD.left + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            fontSize={9}
            fontFamily="IBM Plex Mono, monospace"
            fill="var(--canvas-muted)"
            fillOpacity={0.7}
          >
            YouTube views (log scale)
          </text>
          {/* Y axis label */}
          <text
            x={14}
            y={PAD.top + plotH / 2}
            textAnchor="middle"
            fontSize={9}
            fontFamily="IBM Plex Mono, monospace"
            fill="var(--canvas-muted)"
            fillOpacity={0.7}
            transform={`rotate(-90, 14, ${PAD.top + plotH / 2})`}
          >
            IMDb Rating
          </text>

          {/* Scatter points */}
          {coords.map(s => {
            const cx = toX(s.viewCount);
            const cy = toY(s.imdbRating!);
            const color = SEASON_COLORS[s.season] ?? '#6E6A63';
            const isHov = hovered?.id === s.id;
            return (
              <g
                key={s.id}
                className="cursor-pointer"
                onClick={() => {
                  const nav = (window as any).__kpNav as ((href: string) => void) | undefined;
                  if (nav) nav(`/sketch/${s.slug}`);
                }}
                onMouseEnter={e => {
                  setHovered(s);
                  const rect = (e.currentTarget as SVGElement).closest('svg')!.getBoundingClientRect();
                  setTooltipPos({ x: cx, y: cy });
                }}
                onMouseLeave={() => setHovered(null)}
              >
                {isHov && (
                  <circle cx={cx} cy={cy} r={10} fill={color + '44'} />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHov ? 5.5 : 4}
                  fill={color}
                  fillOpacity={isHov ? 1 : 0.7}
                  stroke={isHov ? color : 'none'}
                  strokeWidth={1}
                />
              </g>
            );
          })}

          {/* Quadrant labels on top of dots — high contrast + canvas halo */}
          {QUADRANT_LABELS.map(q => {
            const inset = 10;
            const isTop = q.corner === 'tl' || q.corner === 'tr';
            const isLeft = q.corner === 'tl' || q.corner === 'bl';
            const x = isLeft ? PAD.left + inset : PAD.left + plotW - inset;
            const y = isTop ? PAD.top + inset : PAD.top + plotH - inset;
            const anchor = isLeft ? 'start' : 'end';
            const titleY = isTop ? y : y - 14;
            const subY = isTop ? y + 14 : y;
            return (
              <g key={q.id} style={{ pointerEvents: 'none' }}>
                <text
                  x={x}
                  y={titleY}
                  textAnchor={anchor}
                  dominantBaseline={isTop ? 'hanging' : 'auto'}
                  fontSize={12}
                  fontWeight="700"
                  fontFamily="Outfit, sans-serif"
                  fill="var(--canvas-fg)"
                  fillOpacity={0.85}
                  stroke="var(--canvas)"
                  strokeWidth={4}
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {q.label}
                </text>
                <text
                  x={x}
                  y={subY}
                  textAnchor={anchor}
                  dominantBaseline={isTop ? 'hanging' : 'auto'}
                  fontSize={9}
                  fontFamily="IBM Plex Mono, monospace"
                  fill="var(--canvas-fg)"
                  fillOpacity={0.55}
                  stroke="var(--canvas)"
                  strokeWidth={3}
                  paintOrder="stroke"
                  strokeLinejoin="round"
                >
                  {q.sub}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Tooltip */}
        {hovered && (
          <div
            className="absolute pointer-events-none z-20"
            style={{
              left: `${(tooltipPos.x / width) * 100}%`,
              top: `${(tooltipPos.y / height) * 100}%`,
              transform: tooltipPos.x > width * 0.6 ? 'translate(-110%, -50%)' : 'translate(16px, -50%)',
            }}
          >
            <div className="bg-ink/95 border border-smoke/20 rounded-lg overflow-hidden shadow-2xl w-48">
              <img
                src={hovered.thumbnail}
                alt={hovered.title}
                className="w-full h-24 object-cover"
                loading="lazy"
              />
              <div className="px-3 py-2">
                <p className="font-body text-xs text-screen leading-snug font-medium line-clamp-2">{hovered.title}</p>
                <p className="font-mono text-[0.6rem] text-smoke mt-1 flex gap-2 flex-wrap">
                  <span style={{ color: SEASON_COLORS[hovered.season] }}>S{hovered.season}</span>
                  <span>{(hovered.viewCount / 1_000_000).toFixed(1)}M views</span>
                  {hovered.imdbRating && <span>★ {hovered.imdbRating}</span>}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Season legend */}
      <div className="flex flex-wrap gap-3 mt-3 px-2 justify-center">
        {[1, 2, 3, 4, 5].map(s => (
          <div key={s} className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: SEASON_COLORS[s] }} />
            <span className="font-mono text-[0.65rem] text-smoke">Season {s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
