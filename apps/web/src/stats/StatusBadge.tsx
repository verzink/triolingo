import type { PatternStatus } from "@triolingo/shared/patterns";

const statusLabels: Record<PatternStatus, string> = {
  new: "New",
  recurring: "Recurring",
  improving: "Improving",
  mastered: "Mastered",
};

const tones: Record<PatternStatus, string> = {
  new: "text-sky",
  recurring: "text-accent-ink",
  improving: "text-positive",
  mastered: "text-muted",
};

export function StatusBadge({ status }: { status: PatternStatus }) {
  return (
    <span
      className={`rounded-full border border-line bg-raised/70 px-2 py-px text-xs font-medium ${tones[status]}`}
    >
      {statusLabels[status]}
    </span>
  );
}
