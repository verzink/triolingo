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
      className="grid size-6 shrink-0 place-items-center self-start rounded-full text-muted transition-colors hover:text-ink"
      onClick={onToggle}
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
