import { useEffect, useState } from 'react';
import { watchedCount } from '../lib/watched';

interface Props {
  total: number;
}

export default function WatchedBar({ total }: Props) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    setCount(watchedCount());
    const handler = () => setCount(watchedCount());
    window.addEventListener('kp-watched-change', handler);
    return () => window.removeEventListener('kp-watched-change', handler);
  }, []);

  const pct = total > 0 ? count / total : 0;
  const radius = 50;
  const circumference = Math.PI * radius;
  const offset = circumference * (1 - pct);

  return (
    <div className="flex flex-col items-center gap-1" title={`${count} of ${total} sketches seen`}>
      <svg
        width="120"
        height="70"
        viewBox="0 0 120 70"
        aria-label={`${count} of ${total} sketches watched`}
        role="img"
      >
        {/* Track */}
        <path
          d="M 10 65 A 50 50 0 0 1 110 65"
          fill="none"
          stroke="var(--canvas-empty, #2a2a2e)"
          strokeWidth="8"
          strokeLinecap="round"
        />
        {/* Gold fill */}
        <path
          d="M 10 65 A 50 50 0 0 1 110 65"
          fill="none"
          stroke="var(--gold, #E8B23A)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <span className="font-mono text-xs text-smoke uppercase tracking-wide">
        {count} / {total} SKETCHES
      </span>
    </div>
  );
}
