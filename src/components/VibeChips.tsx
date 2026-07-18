interface Props {
  vibes: string[];
  activeVibe: string | null;
  onSelect: (vibe: string | null) => void;
}

export default function VibeChips({ vibes, activeVibe, onSelect }: Props) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by vibe">
      <button
        onClick={() => onSelect(null)}
        className={`px-3 py-1 rounded-full text-xs font-mono uppercase transition-colors ${
          activeVibe === null
            ? 'bg-gold text-ink'
            : 'bg-ink border border-smoke/40 text-smoke hover:text-screen'
        }`}
      >
        All
      </button>
      {vibes.map((v) => (
        <button
          key={v}
          onClick={() => onSelect(v === activeVibe ? null : v)}
          className={`px-3 py-1 rounded-full text-xs font-mono uppercase transition-colors ${
            v === activeVibe
              ? 'bg-gold text-ink'
              : 'bg-ink border border-smoke/40 text-smoke hover:text-screen'
          }`}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
