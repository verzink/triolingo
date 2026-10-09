import type { PatternStatus } from "@triolingo/shared/patterns";

const statusLabels: Record<PatternStatus, string> = {
  new: "New",
  recurring: "Recurring",
  improving: "Improving",
  mastered: "Mastered",
};

export function StatusBadge({ status }: { status: PatternStatus }) {
  return (
    <span className="rounded border border-line px-1.5 text-xs font-normal text-muted">
      {statusLabels[status]}
    </span>
  );
}
