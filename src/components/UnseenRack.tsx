import { useEffect, useMemo, useState } from 'react';
import type { Sketch } from '../lib/types';
import { getWatched, markWatched } from '../lib/watched';
import { formatViews } from '../lib/format';

interface Props {
  sketches: Sketch[];
}

/** First-viewport wall of sketches the user hasn't marked seen. */
export default function UnseenRack({ sketches }: Props) {
  const [watched, setWatched] = useState<Set<string>>(() => new Set());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setWatched(getWatched());
    sync();
    setReady(true);
    window.addEventListener('kp-watched-change', sync);
    return () => window.removeEventListener('kp-watched-change', sync);
  }, []);

  const unseen = useMemo(() => {
    const pool = sketches.filter((s) => !watched.has(s.id));
    return [...pool].sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
  }, [sketches, watched]);

  const shown = unseen.slice(0, 12);
  const unseenCount = unseen.length;

  const markSeen = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    markWatched(id);
  };

  return (
    <section className="unseen-rack relative border-b border-smoke/15" aria-label="Sketches you haven't seen">
      <div className="unseen-rack-glow pointer-events-none" aria-hidden="true" />

      <div className="relative z-10 max-w-6xl mx-auto px-4 pt-6 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <div>
            <p className="font-mono text-[0.6rem] text-alert uppercase tracking-[0.25em] mb-1 flex items-center gap-2">
              <span className="unseen-dot" /> Unseen signal
            </p>
            <h2 className="font-display text-2xl sm:text-3xl text-screen uppercase leading-none">
              {ready
                ? unseenCount === 0
                  ? 'All caught up'
                  : `${unseenCount} you haven't seen`
                : 'Loading your dial…'}
            </h2>
            <p className="font-mono text-[0.65rem] text-smoke mt-1.5 max-w-md">
              Red = not marked seen yet. Tap a tile to watch — or mark seen without leaving.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('kp-channel-surf'))}
              className="px-4 py-2 bg-gold text-ink font-display text-xs uppercase tracking-wide rounded hover:bg-gold/90 transition-colors"
            >
              ▶ Surf unseen
            </button>
            <a
              href="#catalog"
              className="px-4 py-2 border border-smoke/40 text-screen font-display text-xs uppercase tracking-wide rounded hover:border-gold hover:text-gold transition-colors"
            >
              Full catalog
            </a>
          </div>
        </div>

        {ready && unseenCount === 0 ? (
          <div className="rounded-lg border border-gold/30 bg-gold/5 px-6 py-10 text-center">
            <p className="font-display text-xl text-gold uppercase">Dial maxed</p>
            <p className="font-mono text-xs text-smoke mt-2">
              Every indexed sketch is marked seen. Surf anyway or dig the catalog.
            </p>
          </div>
        ) : (
          <div className="unseen-mosaic">
            {shown.map((s, i) => {
              const thumb =
                s.thumbnail ||
                `https://img.youtube.com/vi/${s.youtubeId}/mqdefault.jpg`;
              const size =
                i === 0 ? 'mosaic-hero' : i < 4 ? 'mosaic-lg' : 'mosaic-sm';
              return (
                <a
                  key={s.id}
                  href={`/sketch/${s.slug}`}
                  className={`mosaic-tile group relative overflow-hidden rounded border border-smoke/20 hover:border-gold/60 transition-colors ${size}`}
                  style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                >
                  <img
                    src={thumb}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover opacity-85 group-hover:opacity-100 group-hover:scale-[1.03] transition-[opacity,transform] duration-500"
                    loading={i < 4 ? 'eager' : 'lazy'}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-transparent" />
                  <span className="absolute top-2 right-2 unseen-dot" title="Unseen" />
                  <button
                    type="button"
                    onClick={(e) => markSeen(e, s.id)}
                    className="absolute top-2 left-2 opacity-0 group-hover:opacity-100 focus:opacity-100 font-mono text-[0.55rem] uppercase tracking-wider bg-ink/85 text-screen border border-smoke/40 px-1.5 py-0.5 rounded transition-opacity hover:border-gold hover:text-gold"
                    aria-label={`Mark ${s.title} as seen`}
                  >
                    Mark seen
                  </button>
                  <div className="absolute bottom-0 left-0 right-0 p-2.5 sm:p-3">
                    <p className="font-mono text-[0.55rem] text-gold uppercase tracking-wider">
                      S{s.season}E{String(s.episode).padStart(2, '0')}
                      {s.viewCount > 0 ? ` · ${formatViews(s.viewCount)}` : ''}
                    </p>
                    <p
                      className={`font-display text-screen uppercase leading-tight ${
                        i === 0 ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
                      } line-clamp-2`}
                    >
                      {s.title}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        )}

        {ready && unseenCount > shown.length && (
          <p className="font-mono text-[0.65rem] text-smoke text-center mt-5 uppercase tracking-wider">
            +{unseenCount - shown.length} more unseen in the{' '}
            <a href="#catalog" className="text-gold hover:underline">
              catalog
            </a>
          </p>
        )}
      </div>
    </section>
  );
}
