import type { Sketch } from '../lib/types';
import { getWatched } from '../lib/watched';

interface Props {
  sketches: Sketch[];
  onClick?: () => void;
  className?: string;
}

export default function RandomButton({ sketches, onClick, className }: Props) {
  const pickRandom = () => {
    const watched = getWatched();
    const unseen = sketches.filter((s) => !watched.has(s.id));
    const pool = unseen.length > 0 ? unseen : sketches;
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const href = `/sketch/${pick.slug}`;
    // Use the navigate bridge exposed by Base.astro (astro:transitions/client virtual
    // modules cannot be dynamically imported from React).
    const nav = (window as unknown as Record<string, unknown>).__kpNav as
      | ((href: string) => void)
      | undefined;
    if (nav) {
      nav(href);
    }
    // No location.assign fallback — hard reload defeats soft navigation.
    onClick?.();
  };

  return (
    <button
      onClick={pickRandom}
      className={
        className ??
        'px-4 py-2 bg-gold text-ink font-display text-sm uppercase rounded hover:bg-gold/90 transition-colors'
      }
      aria-label="Pick a random unseen sketch"
    >
      Random Sketch
    </button>
  );
}
