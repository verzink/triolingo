import type { ReactNode } from "react";

export function SettingsSection({
  id,
  title,
  help,
  children,
}: {
  id: string;
  title: string;
  help?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  const helpId = `${id}-help`;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      aria-describedby={help === undefined ? undefined : helpId}
      className="rounded-3xl border border-line bg-panel p-5 shadow-glass sm:p-7"
    >
      <h2 id={headingId} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      {help !== undefined && (
        <p id={helpId} className="mt-1.5 text-sm text-muted">
          {help}
        </p>
      )}
      <div className="mt-6 space-y-7">{children}</div>
    </section>
  );
}
