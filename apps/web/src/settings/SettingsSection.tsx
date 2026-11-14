import type { ReactNode } from "react";

export function SettingsSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="rounded-3xl border border-line bg-panel p-5 shadow-glass sm:p-7"
    >
      <h2 id={headingId} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-6 space-y-7">{children}</div>
    </section>
  );
}
