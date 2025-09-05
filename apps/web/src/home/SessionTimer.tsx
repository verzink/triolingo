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
    <>
      <svg
        aria-hidden
        viewBox="0 0 96 96"
        className="pointer-events-none absolute inset-0 size-full -rotate-90 fill-none stroke-2"
      >
        <circle cx={48} cy={48} r={40} className="stroke-line" />
        {remaining > 0 && (
          <circle
            cx={48}
            cy={48}
            r={40}
            pathLength={1}
            strokeDasharray={`${share} 1`}
            strokeDashoffset={share - 1}
            strokeLinecap="round"
            className="stroke-accent"
          />
        )}
      </svg>
      <p className="absolute inset-x-0 top-full mt-1 text-sm text-muted tabular-nums">
        {formatClock(remaining)} left
      </p>
    </>
  );
}
