import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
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

/** Season 0 = YouTube compilations / playlists — not real sketches */
const POINTS = (coordsRaw as SketchCoord[]).filter(c => c.season >= 1 && c.season <= 5);

const SEASON_COLORS: Record<number, string> = {
  1: '#3E63DD',
  2: '#E8B23A',
  3: '#D93D2A',
  4: '#22c55e',
  5: '#a855f7',
};

/** Overview shows season-colored thumbnails by default */
const OVERVIEW_DOT = '#C4B5A0';

const TAG_LABELS: Record<string, string> = {
  sports: 'Sports',
  school: 'School',
  music: 'Music Videos',
  race: 'Race & Identity',
  workplace: 'Workplace',
  relationships: 'Relationships',
  horror: 'Horror',
  food: 'Food',
  sex: 'Sex & Dating',
  crime: 'Crime',
  police: 'Cops',
  travel: 'Travel',
  names: 'Names',
  absurd: 'Absurd',
  politics: 'Politics',
  satire: 'Satire',
};

const VIEW_MIN = Math.min(...POINTS.map(p => p.viewCount));
const VIEW_MAX = Math.max(...POINTS.map(p => p.viewCount));

/** Log scale for overview dots */
function pointRadius(viewCount: number) {
  const t = (Math.log10(viewCount) - Math.log10(VIEW_MIN)) /
    (Math.log10(VIEW_MAX) - Math.log10(VIEW_MIN));
  return 4 + Math.pow(t, 0.85) * 14;
}

/** Thumbs + season rings visible at rest; zoom still enlarges */
const THUMB_FADE_IN = 0;
const THUMB_FULL = 1.0;
const RING_FADE_IN = 0;

/** Default spacing for the slider (1 = tight UMAP, higher = more air) */
const DEFAULT_SPACING = 0.8;

interface ClusterLabel {
  tag: string;
  label: string;
  x: number;
  y: number;
  count: number;
}

interface LayoutPoint {
  sketch: SketchCoord;
  x: number;
  y: number;
}

function kMeans(points: { x: number; y: number }[], k: number, iters = 25) {
  if (points.length === 0) return [] as number[];
  // Deterministic init: spread along sorted x so labels don't jump on remount
  const sorted = points
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.x - b.p.x || a.p.y - b.p.y);
  const centroids = Array.from({ length: Math.min(k, points.length) }, (_, c) => {
    const idx = Math.floor(((c + 0.5) / k) * sorted.length);
    const p = sorted[Math.min(idx, sorted.length - 1)].p;
    return { x: p.x, y: p.y };
  });
  const assign = new Array(points.length).fill(0);

  for (let iter = 0; iter < iters; iter++) {
    for (let i = 0; i < points.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = (points[i].x - centroids[c].x) ** 2 + (points[i].y - centroids[c].y) ** 2;
        if (d < bestD) { bestD = d; best = c; }
      }
      assign[i] = best;
    }
    for (let c = 0; c < centroids.length; c++) {
      let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < points.length; i++) {
        if (assign[i] !== c) continue;
        sx += points[i].x;
        sy += points[i].y;
        n++;
      }
      if (n > 0) {
        centroids[c].x = sx / n;
        centroids[c].y = sy / n;
      }
    }
  }
  return assign;
}

/**
 * Soft collision + optional outward spread.
 * `spacing` 1 = baseline; 2 ≈ double the gaps; 0.5 = packed.
 */
function applyCollision(points: LayoutPoint[], spacing = 1): LayoutPoint[] {
  const out = points.map(p => ({ ...p, x: p.x, y: p.y }));
  const s = Math.max(0.4, Math.min(2.5, spacing));
  const strength = 0.03 + 0.025 * s;
  const iterations = Math.round(35 + 25 * s);

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const minDist = s * (0.022 + 0.014 * (
          (pointRadius(a.sketch.viewCount) + pointRadius(b.sketch.viewCount)) / 36
        ));
        if (dist < minDist) {
          const push = ((minDist - dist) / minDist) * strength;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  // Extra breathing room at higher spacing
  const spread = 1 + (s - 1) * 0.22;
  for (const p of out) {
    p.x = 0.5 + (p.x - 0.5) * spread;
    p.y = 0.5 + (p.y - 0.5) * spread;
    p.x = Math.max(0.02, Math.min(0.98, p.x));
    p.y = Math.max(0.02, Math.min(0.98, p.y));
  }
  return out;
}

function densestPoint(
  members: { x: number; y: number }[],
  radius = 0.07,
): { x: number; y: number } {
  if (members.length === 0) return { x: 0.5, y: 0.5 };
  if (members.length === 1) return members[0];

  let best = members[0];
  let bestCount = -1;
  for (const p of members) {
    let n = 0;
    for (const q of members) {
      if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 < radius * radius) n++;
    }
    if (n > bestCount) {
      bestCount = n;
      best = p;
    }
  }
  return best;
}

function buildClusterLabels(layout: LayoutPoint[]): ClusterLabel[] {
  const k = 14;
  const assign = kMeans(layout.map(p => ({ x: p.x, y: p.y })), k);
  const buckets: { tags: Record<string, number>; indices: number[] }[] =
    Array.from({ length: k }, () => ({ tags: {}, indices: [] }));

  // Global members per tag — labels always anchor here, not on k-means leftovers
  const byTag = new Map<string, { x: number; y: number }[]>();
  for (let i = 0; i < layout.length; i++) {
    const b = buckets[assign[i]];
    const tag = layout[i].sketch.tag;
    b.tags[tag] = (b.tags[tag] || 0) + 1;
    b.indices.push(i);
    if (!byTag.has(tag)) byTag.set(tag, []);
    byTag.get(tag)!.push({ x: layout[i].x, y: layout[i].y });
  }

  const GENERIC = new Set(['other', 'absurd', 'satire']);
  const used = new Set<string>();
  const labels: ClusterLabel[] = [];
  const placed: { x: number; y: number }[] = [];

  function tryPlace(tag: string, minDist = 0.08) {
    if (used.has(tag) || GENERIC.has(tag)) return false;
    if (labels.length >= 14) return false;
    const members = byTag.get(tag);
    if (!members || members.length < 5) return false;

    // Always sit on the densest pocket of THIS tag worldwide
    const peak = densestPoint(members, 0.09);
    const tooClose = placed.some(
      p => (p.x - peak.x) ** 2 + (p.y - peak.y) ** 2 < minDist * minDist,
    );
    if (tooClose) return false;
    used.add(tag);
    placed.push(peak);
    labels.push({
      tag,
      label: TAG_LABELS[tag] || tag,
      x: peak.x,
      y: peak.y,
      count: members.length,
    });
    return true;
  }

  // Pass 1: coherent k-means neighborhoods decide WHICH tags deserve a label
  const orderedBuckets = [...buckets].sort((a, b) => b.indices.length - a.indices.length);
  for (const b of orderedBuckets) {
    if (b.indices.length < 6) continue;
    const sorted = Object.entries(b.tags).sort((a, c) => c[1] - a[1]);
    for (const [tag, count] of sorted) {
      if (count / b.indices.length < 0.2) break;
      if (tryPlace(tag, 0.07)) break;
    }
  }

  // Pass 2: leftover tags that still form a spatial pocket
  const leftover = [...byTag.entries()]
    .filter(([tag]) => !used.has(tag) && !GENERIC.has(tag))
    .sort((a, b) => b[1].length - a[1].length);
  for (const [tag] of leftover) {
    tryPlace(tag, 0.09);
  }

  return labels;
}

interface Tooltip {
  sketch: SketchCoord;
  cx: number;
  cy: number;
}

function formatViews(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export default function SketchUniverse() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imgCache = useRef(new Map<string, HTMLImageElement | 'loading' | 'error'>());

  const offsetRef = useRef({ x: 0, y: 0 });
  const scaleRef = useRef(1);
  const draggingRef = useRef(false);
  const didDragRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const hoverIdRef = useRef<string | null>(null);

  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [imgTick, setImgTick] = useState(0); // force redraw as thumbs load
  const [spacing, setSpacing] = useState(DEFAULT_SPACING);

  const padding = 44;

  const layout = useMemo(() => {
    const raw: LayoutPoint[] = POINTS.map(s => ({ sketch: s, x: s.x, y: s.y }));
    return applyCollision(raw, spacing);
  }, [spacing]);

  const clusterLabels = useMemo(() => buildClusterLabels(layout), [layout]);

  function worldToCanvas(wx: number, wy: number, w: number, h: number) {
    const scale = scaleRef.current;
    const ox = offsetRef.current.x;
    const oy = offsetRef.current.y;
    return {
      cx: wx * (w - padding * 2) * scale + padding + ox,
      cy: wy * (h - padding * 2) * scale + padding + oy,
    };
  }

  function ensureImage(url: string) {
    const cache = imgCache.current;
    if (cache.has(url)) return cache.get(url)!;
    cache.set(url, 'loading');
    const img = new Image();
    img.onload = () => {
      cache.set(url, img);
      setImgTick(t => t + 1);
    };
    img.onerror = () => {
      if (url.includes('maxresdefault')) {
        const fallback = url.replace('maxresdefault', 'hqdefault');
        const img2 = new Image();
        img2.onload = () => {
          cache.set(url, img2);
          setImgTick(t => t + 1);
        };
        img2.onerror = () => cache.set(url, 'error');
        img2.src = fallback;
        return;
      }
      cache.set(url, 'error');
    };
    img.src = url;
    return 'loading';
  }

  function thumbAlpha(scale: number) {
    if (scale <= THUMB_FADE_IN) return 0;
    if (scale >= THUMB_FULL) return 1;
    return (scale - THUMB_FADE_IN) / (THUMB_FULL - THUMB_FADE_IN);
  }

  function ringAlpha(scale: number) {
    if (scale <= RING_FADE_IN) return 0;
    if (scale >= THUMB_FULL) return 1;
    return (scale - RING_FADE_IN) / (THUMB_FULL - RING_FADE_IN);
  }

  /** Labels full at rest; fade once deeply zoomed */
  function labelAlpha(scale: number) {
    if (scale <= 1.4) return 1;
    if (scale >= 2.4) return 0;
    return 1 - (scale - 1.4) / 1.0;
  }

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const logical = (canvas as any).__logical as { w: number; h: number } | undefined;
    const w = logical?.w ?? canvas.clientWidth;
    const h = logical?.h ?? canvas.clientHeight;
    if (!w || !h) return;

    const scale = scaleRef.current;
    const alphaThumb = thumbAlpha(scale);
    const alphaDot = 1 - alphaThumb;
    const alphaRing = ringAlpha(scale);
    const alphaLabel = labelAlpha(scale);
    const hoverId = hoverIdRef.current;

    ctx.clearRect(0, 0, w, h);
    const canvasBg = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#0E0E10';
    const labelBg = getComputedStyle(document.documentElement).getPropertyValue('--canvas-label-bg').trim() || 'rgba(14,14,16,0.72)';
    const labelFg = getComputedStyle(document.documentElement).getPropertyValue('--canvas-label-fg').trim() || 'rgba(245,242,236,0.92)';
    ctx.fillStyle = canvasBg;
    ctx.fillRect(0, 0, w, h);

    // Nodes first (labels draw on top)
    const ordered = layout
      .map(p => ({ ...p, r: pointRadius(p.sketch.viewCount) }))
      .sort((a, b) => a.r - b.r);

    for (const pt of ordered) {
      const { cx, cy } = worldToCanvas(pt.x, pt.y, w, h);
      const r = pt.r * Math.sqrt(scale);
      if (cx < -r * 3 || cy < -r * 3 || cx > w + r * 3 || cy > h + r * 3) continue;

      const seasonColor = SEASON_COLORS[pt.sketch.season] ?? OVERVIEW_DOT;
      const isHovered = hoverId === pt.sketch.id;

      // Glow ONLY on hover — never at rest
      if (isHovered) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
        const grd = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r * 1.25);
        grd.addColorStop(0, seasonColor + '66');
        grd.addColorStop(1, 'transparent');
        ctx.fillStyle = grd;
        ctx.fill();
      }

      // Season-colored fallback while thumbs load
      if (alphaDot > 0.02) {
        ctx.globalAlpha = alphaDot;
        const dotR = Math.max(3, r * 0.52);
        ctx.beginPath();
        ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
        ctx.fillStyle = seasonColor;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Thumbnails visible at rest
      if (alphaThumb > 0.02) {
        const thumbR = Math.max(r * 0.95, 8);
        const img = ensureImage(pt.sketch.thumbnail);
        ctx.globalAlpha = alphaThumb;

        // Season ring with thumbs
        if (alphaRing > 0.02 || THUMB_FADE_IN === 0) {
          ctx.save();
          ctx.globalAlpha = alphaThumb * (THUMB_FADE_IN === 0 ? 1 : alphaRing);
          ctx.beginPath();
          ctx.arc(cx, cy, thumbR + 2.2, 0, Math.PI * 2);
          ctx.strokeStyle = seasonColor;
          ctx.lineWidth = isHovered ? 3 : 2;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, thumbR, 0, Math.PI * 2);
        ctx.clip();
        if (img instanceof HTMLImageElement && img.complete) {
          const iw = img.naturalWidth || img.width;
          const ih = img.naturalHeight || img.height;
          const side = thumbR * 2;
          const scaleCover = Math.max(side / iw, side / ih);
          const dw = iw * scaleCover;
          const dh = ih * scaleCover;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--canvas-empty').trim() || '#1a1a1e';
          ctx.fillRect(cx - thumbR, cy - thumbR, thumbR * 2, thumbR * 2);
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(cx, cy, thumbR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.globalAlpha = 1;
      }
    }

    // Neighborhood labels ON TOP — map-style region names
    if (alphaLabel > 0.04) {
      for (const lab of clusterLabels) {
        const { cx, cy } = worldToCanvas(lab.x, lab.y, w, h);
        if (cx < 40 || cy < 20 || cx > w - 40 || cy > h - 20) continue;

        const fontSize = Math.max(13, Math.min(18, 15 * Math.min(scale, 1.2)));
        ctx.font = `700 ${fontSize}px Outfit, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const text = lab.label.toUpperCase();
        const metrics = ctx.measureText(text);
        const padX = 10;
        const padY = 6;
        const tw = metrics.width + padX * 2;
        const th = fontSize + padY * 2;

        ctx.globalAlpha = alphaLabel;

        ctx.fillStyle = labelBg;
        const rx = cx - tw / 2;
        const ry = cy - th / 2;
        const rad = 4;
        ctx.beginPath();
        ctx.moveTo(rx + rad, ry);
        ctx.arcTo(rx + tw, ry, rx + tw, ry + th, rad);
        ctx.arcTo(rx + tw, ry + th, rx, ry + th, rad);
        ctx.arcTo(rx, ry + th, rx, ry, rad);
        ctx.arcTo(rx, ry, rx + tw, ry, rad);
        ctx.closePath();
        ctx.fill();

        ctx.shadowColor = 'rgba(0,0,0,0.25)';
        ctx.shadowBlur = 4;
        ctx.fillStyle = labelFg;
        ctx.fillText(text, cx, cy);
        ctx.shadowBlur = 0;

        ctx.globalAlpha = 1;
      }
    }
  }, [layout, clusterLabels]);

  // Resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const e = entries[0].contentRect;
      setSize({ w: Math.max(320, e.width), h: Math.min(Math.max(e.width * 0.62, 420), 580) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    canvas.style.width = `${size.w}px`;
    canvas.style.height = `${size.h}px`;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Store logical size for hit-testing
    (canvas as any).__logical = { w: size.w, h: size.h };
    draw();
  }, [size, draw]);

  // Redraw when thumbnails finish loading
  useEffect(() => {
    if (imgTick === 0) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(draw);
  }, [imgTick, draw]);

  const getLogicalSize = () => {
    const canvas = canvasRef.current;
    const logical = (canvas as any)?.__logical as { w: number; h: number } | undefined;
    return logical ?? { w: size.w, h: size.h };
  };

  const getHovered = useCallback((ex: number, ey: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = ex - rect.left;
    const my = ey - rect.top;
    const { w, h } = getLogicalSize();
    const scale = scaleRef.current;
    let best: { pt: SketchCoord; dist: number } | null = null;

    for (const pt of layout) {
      const { cx, cy } = worldToCanvas(pt.x, pt.y, w, h);
      const r = pointRadius(pt.sketch.viewCount) * Math.sqrt(scale);
      const hitR = Math.max(r * (thumbAlpha(scale) > 0.5 ? 1 : 0.6), 8);
      const dist = Math.hypot(mx - cx, my - cy);
      if (dist < hitR + 4 && (!best || dist < best.dist)) {
        best = { pt: pt.sketch, dist };
      }
    }
    return best ? best.pt : null;
  }, [layout]);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(draw);
  }, [draw]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (draggingRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 3) didDragRef.current = true;
      offsetRef.current = {
        x: offsetRef.current.x + dx,
        y: offsetRef.current.y + dy,
      };
      dragStartRef.current = { x: e.clientX, y: e.clientY };
      scheduleDraw();
      setTooltip(null);
      return;
    }

    const hovered = getHovered(e.clientX, e.clientY);
    const nextId = hovered?.id ?? null;
    if (hoverIdRef.current !== nextId) {
      hoverIdRef.current = nextId;
      scheduleDraw();
    }
    if (hovered) {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const { w, h } = getLogicalSize();
      const layoutPt = layout.find(p => p.sketch.id === hovered.id)!;
      const { cx, cy } = worldToCanvas(layoutPt.x, layoutPt.y, w, h);
      setTooltip({ sketch: hovered, cx: cx + rect.left, cy: cy + rect.top });
      canvas.style.cursor = 'pointer';
    } else {
      setTooltip(null);
      canvasRef.current!.style.cursor = draggingRef.current ? 'grabbing' : 'grab';
    }
  }, [getHovered, layout, scheduleDraw]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    draggingRef.current = true;
    didDragRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseUp = useCallback(() => {
    draggingRef.current = false;
  }, []);

  // Native non-passive wheel listener — React's onWheel is passive, so
  // preventDefault() there can't stop the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const logical = (canvas as any).__logical as { w: number; h: number } | undefined;
      const w = logical?.w ?? canvas.clientWidth;
      const h = logical?.h ?? canvas.clientHeight;
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const oldScale = scaleRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const newScale = Math.max(0.45, Math.min(6, oldScale * factor));

      const wx = (mx - padding - offsetRef.current.x) / ((w - padding * 2) * oldScale);
      const wy = (my - padding - offsetRef.current.y) / ((h - padding * 2) * oldScale);
      offsetRef.current = {
        x: mx - padding - wx * (w - padding * 2) * newScale,
        y: my - padding - wy * (h - padding * 2) * newScale,
      };
      scaleRef.current = newScale;
      scheduleDraw();
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [scheduleDraw, padding]);

  // Redraw when theme changes so canvas fill picks up --canvas
  useEffect(() => {
    const onTheme = () => scheduleDraw();
    window.addEventListener('kp-theme', onTheme);
    return () => window.removeEventListener('kp-theme', onTheme);
  }, [scheduleDraw]);

  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (didDragRef.current) return;
    const hovered = getHovered(e.clientX, e.clientY);
    if (hovered) {
      window.open(`/sketch/${hovered.slug}`, '_blank', 'noopener,noreferrer');
    }
  }, [getHovered]);

  const resetView = useCallback(() => {
    scaleRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    scheduleDraw();
  }, [scheduleDraw]);

  return (
    <div ref={containerRef} className="relative w-full select-none">
      <div className="flex flex-wrap gap-3 mb-3 px-4 justify-center items-center">
        <span className="font-mono text-[0.6rem] text-smoke/70 uppercase tracking-widest">
          Thumbnails · size = views · ring = season
        </span>
        <span className="text-smoke/30">·</span>
        {[1, 2, 3, 4, 5].map(s => (
          <div key={s} className="flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ background: SEASON_COLORS[s] }}
            />
            <span className="font-mono text-[0.6rem] text-smoke uppercase tracking-widest">
              S{s}
            </span>
          </div>
        ))}
        <label className="flex items-center gap-2 ml-2 font-mono text-[0.6rem] text-smoke uppercase tracking-widest">
          Spacing
          <input
            type="range"
            min={0.6}
            max={2.2}
            step={0.1}
            value={spacing}
            onChange={e => setSpacing(parseFloat(e.target.value))}
            className="w-24 accent-gold cursor-pointer"
            aria-label="Node spacing"
          />
          <span className="text-smoke/50 w-6 tabular-nums normal-case tracking-normal">
            {spacing.toFixed(1)}
          </span>
        </label>
        <button
          type="button"
          onClick={resetView}
          className="font-mono text-[0.6rem] text-smoke/70 hover:text-gold uppercase tracking-widest ml-1"
        >
          Reset zoom
        </button>
      </div>

      <canvas
        ref={canvasRef}
        className="w-full cursor-grab active:cursor-grabbing rounded-lg"
        style={{ background: 'var(--canvas)', display: 'block', touchAction: 'none' }}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setTooltip(null);
          draggingRef.current = false;
          if (hoverIdRef.current) {
            hoverIdRef.current = null;
            scheduleDraw();
          }
        }}
        onClick={handleClick}
      />

      {tooltip && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{
            left: tooltip.cx + 16,
            top: tooltip.cy - 24,
            maxWidth: 220,
          }}
        >
          <div className="bg-ink/95 border border-smoke/25 rounded-lg overflow-hidden shadow-2xl w-52">
            <img
              src={tooltip.sketch.thumbnail}
              alt=""
              className="w-full h-28 object-cover"
              loading="lazy"
            />
            <div className="px-3 py-2">
              <p className="font-body text-xs text-screen leading-snug font-medium line-clamp-2">
                {tooltip.sketch.title}
              </p>
              <p className="font-mono text-[0.6rem] text-smoke mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
                <span style={{ color: SEASON_COLORS[tooltip.sketch.season] }}>
                  Season {tooltip.sketch.season}
                </span>
                <span>{formatViews(tooltip.sketch.viewCount)} views</span>
                {tooltip.sketch.imdbRating != null && (
                  <span>IMDb {tooltip.sketch.imdbRating.toFixed(1)}</span>
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
