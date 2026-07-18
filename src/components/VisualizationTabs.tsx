import { useState, lazy, Suspense } from 'react';
import ChartInfoModal from './ChartInfoModal';

const SketchUniverse = lazy(() => import('./SketchUniverse'));
const GuestConstellation = lazy(() => import('./GuestConstellation'));
const ViewsRatingScatter = lazy(() => import('./ViewsRatingScatter'));
const EpisodeHeatmap = lazy(() => import('./EpisodeHeatmap'));

const TABS = [
  {
    id: 'universe',
    label: 'The Universe',
    subtitle: 'Every sketch as a thumbnail — drag, zoom, click to open in a new tab',
    info: {
      title: 'The Universe',
      paragraphs: [
        'Every Key & Peele sketch is plotted in 2D from its text embedding — a 384-dimensional vector built from titles, descriptions, transcripts, and tags. UMAP compresses that space so sketches with similar themes land near each other.',
        'Neighborhood labels (Sports, School, Music Videos, …) come from clustering the 2D points and naming each region by its dominant tag, anchored on that tag’s densest pocket of sketches.',
      ],
      bullets: [
        'Position — UMAP projection of sketch embeddings',
        'Node size — log scale of YouTube view count',
        'Ring color — season (S1–S5)',
        'Spacing — soft collision so thumbs don’t stack completely',
        'Click — opens the sketch page in a new tab',
      ],
    },
  },
  {
    id: 'guests',
    label: 'Guest Sky',
    subtitle: 'Recurring guests arranged by season — click to see their sketches',
    info: {
      title: 'Guest Sky',
      paragraphs: [
        'Guests are pulled from episode and cameo credits across the catalog. Each person is placed on a season “orbit” based on the season they first appear, sized by how many sketches they show up in.',
        'Headshots come from Wikidata when available; otherwise initials fill the node. Click a guest to open a strip of their linked sketches.',
      ],
      bullets: [
        'Orbit — first-appearance season (S1 nearest center → S5 outer)',
        'Size — number of sketch appearances',
        'Image — Wikidata headshot or initials',
        'Click — episode/sketch strip under the chart',
      ],
    },
  },
  {
    id: 'scatter',
    label: 'Hits vs Critics',
    subtitle: 'YouTube views × IMDb rating — four quadrants, every sketch',
    info: {
      title: 'Hits vs Critics',
      paragraphs: [
        'Each sketch is a point with YouTube views on a log scale (X) and IMDb episode rating (Y). Median lines split the field into four quadrants so you can see popularity vs. critical score at a glance.',
      ],
      bullets: [
        'Viral Classics — high views, high rating',
        'Critic Darlings — lower views, high rating',
        'Quiet Gems — lower views, lower rating',
        'Loud & Meh — high views, lower rating',
        'Dot color — season · Click opens the sketch',
      ],
    },
  },
  {
    id: 'grid',
    label: 'Season Grid',
    subtitle: 'Episode ratings across all five seasons — hover for details',
    info: {
      title: 'Season Grid',
      paragraphs: [
        'A season × episode heatmap of IMDb ratings. Rows are seasons, columns are episode numbers within the season. Color runs from cooler (lower) to warmer/greener (higher).',
        'Hover a cell for the episode title, guests, air date, and sketch thumbnails from that episode.',
      ],
      bullets: [
        'Color — IMDb rating (roughly 6.0 → 9.5)',
        'Empty cells — no episode in that slot',
        'Hover — guests + sketch strip · Click a thumb to open',
      ],
    },
  },
] as const;

type TabId = (typeof TABS)[number]['id'];

function Spinner() {
  return (
    <div className="flex items-center justify-center h-64">
      <div className="w-6 h-6 border-2 border-smoke/30 border-t-gold rounded-full animate-spin" />
    </div>
  );
}

function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M12 11v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="8" r="1.2" fill="currentColor" />
    </svg>
  );
}

export default function VisualizationTabs() {
  const [active, setActive] = useState<TabId>('universe');
  const [infoOpen, setInfoOpen] = useState(false);
  const current = TABS.find(t => t.id === active)!;

  return (
    <div className="w-full">
      {/* Subtitle + info */}
      <div className="flex items-center justify-center gap-2 mb-6 px-4 min-h-[1.25rem]">
        <p className="font-mono text-xs text-smoke text-center transition-all duration-300">
          {current.subtitle}
        </p>
        <button
          type="button"
          onClick={() => setInfoOpen(true)}
          className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-smoke/30 text-smoke hover:text-gold hover:border-gold/50 transition-colors shrink-0"
          aria-label={`How ${current.label} is made`}
          title="How this chart is made"
        >
          <InfoIcon />
        </button>
      </div>

      {/* Tab strip */}
      <div
        className="flex overflow-x-auto scrollbar-none border-b border-smoke/15 mb-6 px-4"
        role="tablist"
      >
        {TABS.map(tab => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActive(tab.id);
                setInfoOpen(false);
              }}
              className={[
                'relative flex-shrink-0 px-5 py-3 font-mono text-[0.7rem] uppercase tracking-widest transition-colors duration-200',
                isActive
                  ? 'text-gold'
                  : 'text-smoke hover:text-screen',
              ].join(' ')}
            >
              {tab.label}
              {isActive && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold"
                  style={{ borderRadius: '1px 1px 0 0' }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Panel */}
      <div className="px-2 sm:px-4">
        <Suspense fallback={<Spinner />}>
          {active === 'universe' && <SketchUniverse />}
          {active === 'guests' && <GuestConstellation />}
          {active === 'scatter' && <ViewsRatingScatter />}
          {active === 'grid' && <EpisodeHeatmap />}
        </Suspense>
      </div>

      <ChartInfoModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title={current.info.title}
        paragraphs={[...current.info.paragraphs]}
        bullets={[...current.info.bullets]}
      />
    </div>
  );
}
