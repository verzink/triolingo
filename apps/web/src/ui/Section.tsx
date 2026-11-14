import { type ReactNode, useId } from "react";
import { glassCard } from "./glass-card";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={`mt-6 p-5 sm:p-6 ${glassCard}`}>
      <h2 id={headingId} className="mb-4 text-lg font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}
