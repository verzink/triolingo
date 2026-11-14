import { type ReactNode, useId } from "react";
import { glassCard } from "../ui/glass-card";

export function Card({
  title,
  subline,
  sublineId,
  aside,
  className = "",
  children,
}: {
  title: string;
  subline?: string;
  sublineId?: string;
  aside?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={`min-w-0 p-5 sm:p-6 ${glassCard} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {aside}
      </div>
      {subline !== undefined && (
        <p id={sublineId} className="mt-1 text-sm text-pretty text-muted">
          {subline}
        </p>
      )}
      {children}
    </section>
  );
}
