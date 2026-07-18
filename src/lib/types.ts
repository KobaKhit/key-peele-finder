export interface Sketch {
  id: string;
  title: string;
  slug: string;
  season: number;
  episode: number;
  episodeTitle: string;
  episodeOverall: number;
  airDate: string;
  description: string;
  youtubeId: string;
  thumbnail: string;
  durationSeconds: number;
  characters: string[];
  cameos: string[];
  /** Episode-level IMDb guests (may not be confirmed for this specific sketch) */
  episodeGuests?: string[];
  tags: string[];
  vibes: string[];
  transcript: string | null;
  quoteSnippets: string[];
  url: string;
  imdbEpisodeId: string;
  imdbRating: number | null;
  viewCount: number;
  sources: {
    youtube?: boolean;
    wikipediaSummary?: boolean;
    imdbPlot?: boolean;
    matchMethod?: string;
  };
}

export interface Episode {
  overall: number;
  season: number;
  inSeason: number;
  /** @deprecated alias kept for compatibility */
  episode?: number;
  episodeOverall?: number;
  title: string;
  airDate: string;
  description?: string;
  wikipediaSummary?: string;
  prodCode?: string;
  viewersMillions?: number | null;
  imdbId: string;
  imdbRating: number;
  imdbPlot?: string | null;
  episodeGuests: { name: string; nconst?: string; category?: string }[] | string[];
  sketchIds: string[];
  sketches?: string[];
}

export interface Embedding {
  id: string;
  vector: number[];
}

export interface ConciergeResponse {
  answer: string;
  hits: Sketch[];
}
