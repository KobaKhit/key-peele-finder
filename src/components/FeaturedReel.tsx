import { useMemo } from 'react';
import type { Sketch } from '../lib/types';
import { formatViews } from '../lib/format';

interface Props {
  sketches: Sketch[];
}

/** Infinite horizontal reel of top-viewed sketch thumbnails — visual atmosphere, not the catalog. */
export default function FeaturedReel({ sketches }: Props) {
  const top = useMemo(() => {
    return [...sketches]
      .filter((s) => s.viewCount > 0 && s.thumbnail)
      .sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0))
      .slice(0, 18);
  }, [sketches]);

  if (top.length === 0) return null;

  // Duplicate for seamless loop
  const loop = [...top, ...top];

  return (
    <section className="broadcast-reel relative overflow-hidden border-y border-smoke/15 py-4" aria-label="Featured sketches reel">
      <div className="absolute left-0 top-0 bottom-0 w-16 z-10 pointer-events-none bg-gradient-to-r from-ink to-transparent" />
      <div className="absolute right-0 top-0 bottom-0 w-16 z-10 pointer-events-none bg-gradient-to-l from-ink to-transparent" />

      <div className="broadcast-reel-track flex gap-3 w-max">
        {loop.map((s, i) => (
          <a
            key={`${s.id}-${i}`}
            href={`/sketch/${s.slug}`}
            className="reel-card group relative shrink-0 w-44 sm:w-52 aspect-video overflow-hidden rounded border border-smoke/20 hover:border-gold/50 transition-colors"
            tabIndex={i >= top.length ? -1 : 0}
            aria-hidden={i >= top.length}
          >
            <img
              src={s.thumbnail || `https://img.youtube.com/vi/${s.youtubeId}/mqdefault.jpg`}
              alt=""
              className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-transparent to-transparent" />
            <div className="absolute bottom-1.5 left-2 right-2">
              <p className="font-mono text-[0.55rem] text-gold uppercase tracking-wider">
                {formatViews(s.viewCount)} views
              </p>
              <p className="font-display text-[0.65rem] text-screen uppercase truncate leading-tight">
                {s.title}
              </p>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
