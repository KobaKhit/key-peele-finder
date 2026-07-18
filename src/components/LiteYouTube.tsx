import { useEffect, useState } from 'react';

interface Props {
  videoId: string;
  title: string;
}

export default function LiteYouTube({ videoId, title }: Props) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    import('lite-youtube-embed/src/lite-yt-embed.js').catch(() => {});
    setMounted(true);
  }, []);

  if (!mounted) {
    // SSR / pre-hydration placeholder with a visible play affordance
    return (
      <div
        className="kp-video-placeholder"
        aria-label={`Video: ${title}`}
        style={{
          backgroundImage: `url(https://i.ytimg.com/vi/${videoId}/hqdefault.jpg)`,
        }}
      >
        <span className="kp-play-icon" aria-hidden="true" />
      </div>
    );
  }

  return (
    // @ts-expect-error lite-youtube is a custom element
    <lite-youtube
      videoid={videoId}
      playlabel={`Play: ${title}`}
      style={{
        backgroundImage: `url(https://i.ytimg.com/vi/${videoId}/hqdefault.jpg)`,
      }}
    >
      {/* Class must be lyt-playbtn — library CSS only styles that name */}
      <button type="button" className="lyt-playbtn" aria-label={`Play: ${title}`}>
        <span className="lyt-visually-hidden">Play</span>
      </button>
    </lite-youtube>
  );
}
