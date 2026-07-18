import { useEffect, useRef, useState, useCallback } from 'react';
import type { Sketch } from '../lib/types';
import { markWatched, toggleFavorite, isFavorite, getWatched } from '../lib/watched';

interface Props {
  sketches: Sketch[];
}

export default function ChannelSurf({ sketches }: Props) {
  const [active, setActive] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [faved, setFaved] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const playerRef = useRef<YT.Player | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const shuffledOrder = useRef<number[]>([]);
  const reducedMotion = useRef(false);

  const current = sketches[currentIdx] as Sketch | undefined;

  useEffect(() => {
    reducedMotion.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    const rebuild = () => {
      const watched = getWatched();
      const unseenIdx: number[] = [];
      const seenIdx: number[] = [];
      sketches.forEach((s, i) => {
        if (watched.has(s.id)) seenIdx.push(i);
        else unseenIdx.push(i);
      });
      const shuffle = (order: number[]) => {
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
        return order;
      };
      shuffledOrder.current = [...shuffle(unseenIdx), ...shuffle(seenIdx)];
    };
    rebuild();
    window.addEventListener('kp-watched-change', rebuild);
    return () => window.removeEventListener('kp-watched-change', rebuild);
  }, [sketches]);

  const loadYTApi = useCallback(() => {
    if ((window as unknown as Record<string, unknown>).YT?.Player) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('YouTube API timeout')), 10000);
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => { clearTimeout(timeout); reject(new Error('Failed to load YouTube API')); };
      document.head.appendChild(tag);
      (window as unknown as Record<string, () => void>).onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
  }, []);

  const startSurf = useCallback(async () => {
    if (sketches.length === 0) return;
    setActive(true);
    setCurrentIdx(shuffledOrder.current[0] ?? 0);
    try {
      await loadYTApi();
      setYtReady(true);
    } catch {
      setYtReady(false);
    }
  }, [sketches.length, loadYTApi]);

  useEffect(() => {
    if (!active || !current) return;
    setFaved(isFavorite(current.id));

    if (!(window as unknown as Record<string, unknown>).YT?.Player) return;

    const createPlayer = () => {
      if (playerRef.current) {
        playerRef.current.loadVideoById(current.youtubeId);
        return;
      }
      playerRef.current = new (window as unknown as { YT: typeof YT }).YT.Player('kp-surf-player', {
        videoId: current.youtubeId,
        playerVars: { autoplay: 1, controls: 0, modestbranding: 1, rel: 0 },
        events: {
          onStateChange: (e: YT.OnStateChangeEvent) => {
            if (e.data === 0) goNext();
          },
        },
      });
    };

    createPlayer();
  }, [active, currentIdx, ytReady]);

  const goNext = useCallback(() => {
    if (current) markWatched(current.id);
    const curShuffleIdx = shuffledOrder.current.indexOf(currentIdx);
    const nextShuffleIdx = (curShuffleIdx + 1) % sketches.length;
    setCurrentIdx(shuffledOrder.current[nextShuffleIdx] ?? 0);
  }, [current, currentIdx, sketches.length]);

  const handleFav = useCallback(() => {
    if (!current) return;
    const nowFav = toggleFavorite(current.id);
    setFaved(nowFav);
  }, [current]);

  const exit = useCallback(() => {
    setActive(false);
    setYtReady(false);
    if (playerRef.current) {
      playerRef.current.destroy();
      playerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exit();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowUp') handleFav();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active, exit, goNext, handleFav]);

  useEffect(() => {
    const handler = () => {
      void startSurf();
    };
    window.addEventListener('kp-channel-surf', handler);
    return () => window.removeEventListener('kp-channel-surf', handler);
  }, [startSurf]);

  if (!active) {
    return (
      <button
        onClick={startSurf}
        className="channel-surf-btn"
        aria-label="Start Channel Surf mode"
      >
        ▶ CHANNEL SURF
      </button>
    );
  }

  const glitchClass = reducedMotion.current ? '' : 'glitch-in';

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[9999] bg-ink flex flex-col items-center justify-center"
    >
      <div id="kp-surf-player" className={`w-full h-full max-w-[100vw] max-h-[100vh] ${glitchClass}`} />

      {/* OSD */}
      {current && (
        <div className="absolute bottom-6 left-6 right-6 osd-overlay">
          <div className="flex items-center gap-2 flex-wrap">
            <span>CH {String(currentIdx + 1).padStart(3, '0')}</span>
            <span className="text-smoke/40">·</span>
            <span className="truncate max-w-[50vw]">"{current.title}"</span>
            <span className="text-smoke/40">·</span>
            <span>S{current.season}E{String(current.episode).padStart(2, '0')}</span>
            <span className="text-smoke/40">·</span>
            <span className="text-alert">●</span>
            <span>ON AIR</span>
          </div>
          <div className="mt-1 text-[0.6rem] text-smoke/50">
            → next · ↑ fav · Esc exit
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="absolute top-4 right-4 flex gap-3">
        <button
          onClick={handleFav}
          className={`text-2xl ${faved ? 'text-gold' : 'text-smoke'} hover:text-gold transition-colors`}
          aria-label="Favorite this sketch"
          title="↑ Favorite"
        >
          ★
        </button>
        <button
          onClick={goNext}
          className="text-2xl text-smoke hover:text-screen transition-colors"
          aria-label="Next sketch"
          title="→ Next"
        >
          →
        </button>
        <button
          onClick={exit}
          className="text-2xl text-smoke hover:text-alert transition-colors"
          aria-label="Exit Channel Surf"
          title="Esc Exit"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
