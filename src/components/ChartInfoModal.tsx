import { useEffect, useRef } from 'react';

interface Props {
  title: string;
  paragraphs: string[];
  bullets?: string[];
  open: boolean;
  onClose: () => void;
}

export default function ChartInfoModal({ title, paragraphs, bullets, open, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chart-info-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-ink/70 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg max-h-[min(80dvh,36rem)] overflow-y-auto rounded-xl border border-smoke/25 bg-panel shadow-2xl">
        <div className="sticky top-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-smoke/15 bg-panel/95 backdrop-blur-sm">
          <div>
            <p className="font-mono text-[0.6rem] text-gold uppercase tracking-[0.2em] mb-1">
              How it&apos;s made
            </p>
            <h3
              id="chart-info-title"
              className="font-display text-lg text-screen uppercase leading-tight"
            >
              {title}
            </h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="font-mono text-smoke hover:text-screen text-lg leading-none px-1.5 py-0.5"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          {paragraphs.map((p, i) => (
            <p key={i} className="font-body text-sm text-screen/85 leading-relaxed">
              {p}
            </p>
          ))}
          {bullets && bullets.length > 0 && (
            <ul className="space-y-2 pt-1">
              {bullets.map((b, i) => (
                <li
                  key={i}
                  className="font-mono text-[0.7rem] text-smoke leading-relaxed pl-3 border-l-2 border-gold/40"
                >
                  {b}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
