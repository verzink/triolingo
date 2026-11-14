import { useEffect, useState } from "react";
import { formatClock } from "./clock";

export function SessionTimer({ sessionMinutes }: { sessionMinutes: number }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((performance.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const total = sessionMinutes * 60;
  const remaining = Math.max(0, total - elapsed);
  const share = remaining / total;

  return (
    <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/60 py-1 pr-3.5 pl-2 text-sm text-muted tabular-nums">
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 -rotate-90 fill-none stroke-[2.5]">
        <circle cx={10} cy={10} r={8} className="stroke-white/12" />
        {remaining > 0 && (
          <circle
            cx={10}
            cy={10}
            r={8}
            pathLength={1}
            strokeDasharray={`${share} 1`}
            strokeDashoffset={share - 1}
            strokeLinecap="round"
            className="stroke-accent-ink"
          />
        )}
      </svg>
      {formatClock(remaining)} left
    </p>
  );
}
