import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { Sketch } from '../lib/types';
import { search, filterByVibe, buildIndex } from '../lib/search';
import SketchCard from './SketchCard';
import VibeChips from './VibeChips';
import RandomButton from './RandomButton';

interface Props {
  sketches: Sketch[];
}

type SortMode = 'relevance' | 'views-desc' | 'views-asc' | 'title';

function sortSketches(pool: Sketch[], mode: SortMode, hasQuery: boolean): Sketch[] {
  const list = [...pool];
  switch (mode) {
    case 'views-desc':
      return list.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
    case 'views-asc':
      return list.sort((a, b) => (a.viewCount || 0) - (b.viewCount || 0));
    case 'title':
      return list.sort((a, b) => a.title.localeCompare(b.title));
    case 'relevance':
    default:
      if (hasQuery) return list;
      return list.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
  }
}

export default function SearchApp({ sketches }: Props) {
  const [query, setQuery] = useState('');
  const [activeVibe, setActiveVibe] = useState<string | null>(null);
  const [characterFilter, setCharacterFilter] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('views-desc');
  const [results, setResults] = useState<Sketch[]>(() =>
    sortSketches(sketches, 'views-desc', false),
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (sketches.length > 0) buildIndex(sketches);
  }, [sketches]);

  useEffect(() => {
    const handler = (e: Event) => {
      const name = (e as CustomEvent<string>).detail;
      setCharacterFilter((prev) => (prev === name ? null : name));
    };
    window.addEventListener('kp-filter-character', handler);
    return () => window.removeEventListener('kp-filter-character', handler);
  }, []);

  const allVibes = useMemo(() => {
    const set = new Set<string>();
    sketches.forEach((s) => s.vibes?.forEach((v) => set.add(v)));
    return [...set].sort();
  }, [sketches]);

  const doSearch = useCallback(
    (q: string, vibe: string | null, charName: string | null, sort: SortMode) => {
      let pool: Sketch[];
      if (q.trim()) {
        pool = search(q, sketches);
      } else {
        pool = sketches;
      }
      if (vibe) {
        pool = filterByVibe(pool, vibe);
      }
      if (charName) {
        pool = pool.filter(
          (s) =>
            s.characters?.includes(charName) || s.cameos?.includes(charName),
        );
      }
      setResults(sortSketches(pool, sort, Boolean(q.trim())));
    },
    [sketches],
  );

  const charFilterRef = useRef(characterFilter);
  charFilterRef.current = characterFilter;
  const queryRef = useRef(query);
  queryRef.current = query;
  const vibeRef = useRef(activeVibe);
  vibeRef.current = activeVibe;
  const sortRef = useRef(sortMode);
  sortRef.current = sortMode;

  useEffect(() => {
    doSearch(queryRef.current, vibeRef.current, characterFilter, sortRef.current);
  }, [characterFilter, doSearch]);

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(
      () => doSearch(val, activeVibe, characterFilter, sortMode),
      200,
    );
  };

  const handleVibeChange = (vibe: string | null) => {
    setActiveVibe(vibe);
    doSearch(query, vibe, characterFilter, sortMode);
  };

  const handleSortChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as SortMode;
    setSortMode(next);
    doSearch(query, activeVibe, characterFilter, next);
  };

  const clearCharFilter = () => {
    setCharacterFilter(null);
    doSearch(query, activeVibe, null, sortMode);
  };

  return (
    <section className="w-full max-w-6xl mx-auto px-4">
      {/* Search bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center mb-4">
        <div className="relative flex-1 w-full">
          <input
            type="search"
            value={query}
            onChange={handleQueryChange}
            placeholder="Search sketches, characters, quotes…"
            className="w-full bg-ink border border-smoke/40 rounded-lg px-4 py-3 text-screen font-body placeholder:text-smoke/60 focus:border-gold transition-colors"
            aria-label="Search sketches"
          />
          {query && (
            <button
              onClick={() => {
                setQuery('');
                doSearch('', activeVibe, characterFilter, sortMode);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-smoke hover:text-screen"
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>
        <RandomButton sketches={sketches} />
      </div>

      {/* Active character filter badge */}
      {characterFilter && (
        <div className="mb-4 flex items-center gap-2">
          <span className="font-mono text-xs text-gold uppercase">
            Filtered to: {characterFilter}
          </span>
          <button
            onClick={clearCharFilter}
            className="text-smoke hover:text-screen text-xs font-mono"
          >
            × clear
          </button>
        </div>
      )}

      {/* Vibe filters */}
      <VibeChips
        vibes={allVibes}
        activeVibe={activeVibe}
        onSelect={handleVibeChange}
      />

      {/* Results count + sort */}
      <div className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs text-smoke uppercase">
          {results.length} {results.length === 1 ? 'sketch' : 'sketches'} found
        </span>
        <label className="flex items-center gap-2 font-mono text-xs text-smoke uppercase">
          Sort
          <select
            value={sortMode}
            onChange={handleSortChange}
            className="bg-ink border border-smoke/40 rounded px-2 py-1.5 text-screen font-mono text-xs uppercase focus:border-gold"
            aria-label="Sort sketches"
          >
            <option value="views-desc">Views · high to low</option>
            <option value="views-asc">Views · low to high</option>
            <option value="title">Title A–Z</option>
            <option value="relevance">Search relevance</option>
          </select>
        </label>
      </div>

      {/* Results */}
      <div className="mt-2">
        {results.length === 0 ? (
          <div className="text-center py-16">
            <p className="font-display text-xl text-smoke uppercase">
              {sketches.length === 0 ? 'No sketch data loaded yet' : 'Nothing.'}
            </p>
            <p className="text-sm text-smoke/70 mt-2 font-mono max-w-md mx-auto">
              {sketches.length === 0
                ? 'Add sketches to src/data/sketches.json'
                : "Which, statistically, means it's one you haven't seen. Try fewer words."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {results.map((s) => (
              <SketchCard key={s.id} sketch={s} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
