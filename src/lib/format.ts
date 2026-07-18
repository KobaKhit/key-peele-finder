/** Format YouTube view counts compactly: 1.2M, 340K, 980 */
export function formatViews(n: number | null | undefined): string {
  const v = Number(n) || 0;
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `${m >= 10 ? m.toFixed(0) : m.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (v >= 1_000) {
    const k = v / 1_000;
    return `${k >= 10 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(v);
}

/** Theme CSS var helper */
export function themeVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** Theme canvas background */
export function canvasColor(): string {
  return themeVar('--canvas', '#0E0E10');
}
