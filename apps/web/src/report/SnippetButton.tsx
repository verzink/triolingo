import { Play, Square } from "lucide-react";

export function SnippetButton({
  quote,
  playing,
  onToggle,
}: {
  quote: string;
  playing: boolean;
  onToggle: () => void;
}) {
  const Icon = playing ? Square : Play;
  return (
    <button
      type="button"
      aria-label={`${playing ? "Stop" : "Play"} “${quote}”`}
      className={`grid size-7 shrink-0 place-items-center self-start rounded-full border transition-colors ${playing ? "border-accent-bright/60 bg-selected text-ink" : "border-white/12 bg-raised/60 text-muted hover:border-white/25 hover:text-ink"}`}
      onClick={onToggle}
    >
      <Icon aria-hidden className="size-3.5 fill-current" />
    </button>
  );
}
