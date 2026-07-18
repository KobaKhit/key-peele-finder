import type { Sketch } from '../lib/types';
import { isWatched, markWatched, unmarkWatched } from '../lib/watched';
import { formatViews } from '../lib/format';
import { useState } from 'react';

interface Props {
  sketch: Sketch;
}

export default function SketchCard({ sketch }: Props) {
  const [watched, setWatched] = useState(() => isWatched(sketch.id));

  const toggleWatched = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (watched) {
      unmarkWatched(sketch.id);
      setWatched(false);
    } else {
      markWatched(sketch.id);
      setWatched(true);
    }
  };

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const formatDate = (d: string) => {
    if (!d) return '';
    const date = new Date(d);
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const yy = String(date.getFullYear()).slice(-2);
    return `${mm}.${dd}.${yy}`;
  };

  const views = formatViews(sketch.viewCount);

  return (
    <a
      href={`/sketch/${sketch.slug}`}
      className="flip-card block rounded-lg overflow-hidden group"
    >
      <div className="flip-card-inner w-full h-full">
        <div className="flip-card-front w-full h-full relative">
          <img
            src={
              sketch.thumbnail ||
              `https://img.youtube.com/vi/${sketch.youtubeId}/mqdefault.jpg`
            }
            alt={sketch.title}
            className={`w-full h-full object-cover ${watched ? 'saturate-[0.3]' : ''}`}
            loading="lazy"
          />
          <div className="absolute top-2 left-2 flex gap-1">
            {sketch.cameos && sketch.cameos.length > 0 && (
              <span className="bg-signal text-screen text-[0.6rem] font-mono px-1.5 py-0.5 rounded font-bold">
                CAMEO
              </span>
            )}
          </div>

          <div className="absolute top-2 right-2">
            {watched ? (
              <span className="text-[0.6rem] font-mono text-smoke bg-ink/80 backdrop-blur-sm px-1.5 py-0.5 rounded uppercase tracking-wider">
                SEEN
              </span>
            ) : (
              <span className="unseen-dot" title="Unseen" />
            )}
          </div>

          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-ink/95 via-ink/60 to-transparent p-3 pt-8">
            <h3 className="font-display text-sm text-screen uppercase leading-tight truncate">
              {sketch.title}
            </h3>
            <p className="font-mono text-[0.6rem] text-smoke/80 mt-0.5 tracking-wide">
              S{sketch.season}E{String(sketch.episode).padStart(2, '0')} ·{' '}
              {formatDuration(sketch.durationSeconds)}
              {sketch.viewCount > 0 ? ` · ${views} views` : ''}
              {sketch.airDate ? ` · AIRED ${formatDate(sketch.airDate)}` : ''}
            </p>
          </div>
        </div>

        <div className="flip-card-back w-full h-full bg-ink border border-smoke/30 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-sm text-gold uppercase mb-2 truncate">
              {sketch.title}
            </h3>
            <p className="text-xs text-screen/80 line-clamp-3 leading-relaxed">
              {sketch.description || 'No description available.'}
            </p>

            {sketch.viewCount > 0 && (
              <p className="mt-2 font-mono text-[0.65rem] text-smoke">
                {views} YouTube views
              </p>
            )}

            {sketch.characters && sketch.characters.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {sketch.characters.slice(0, 4).map((c) => (
                  <span
                    key={c}
                    className="text-[0.6rem] font-mono text-smoke border border-smoke/30 px-1 rounded"
                  >
                    {c}
                  </span>
                ))}
                {sketch.characters.length > 4 && (
                  <span className="text-[0.55rem] font-mono text-smoke/50">
                    +{sketch.characters.length - 4}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            onClick={toggleWatched}
            className="mt-2 text-xs font-mono text-gold hover:text-screen transition-colors self-start"
          >
            {watched ? '× MARK UNSEEN' : '✓ MARK SEEN'}
          </button>
        </div>
      </div>
    </a>
  );
}
