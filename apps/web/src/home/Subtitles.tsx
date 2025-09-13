import { Captions, CaptionsOff } from "lucide-react";
import { Conversation } from "../conversation/context";

export function SubtitlesToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const Icon = on ? Captions : CaptionsOff;
  return (
    <button
      type="button"
      aria-pressed={on}
      className="flex items-center gap-1.5 rounded-sm transition-colors hover:text-ink aria-pressed:text-ink"
      onClick={onToggle}
    >
      <Icon aria-hidden className="size-4" />
      Subtitles
    </button>
  );
}

export function Subtitles() {
  const partnerName = Conversation.useSelector(({ context }) => context.session?.partnerName ?? "");
  const partnerText = Conversation.useSelector(({ context }) => context.partnerText);
  const learnerText = Conversation.useSelector(({ context }) => context.learnerText);

  return (
    <div className="flex w-full max-w-xl flex-col gap-4">
      {partnerText !== "" && <Line speaker={partnerName} text={partnerText} />}
      {learnerText !== "" && <Line speaker="You" text={learnerText} />}
    </div>
  );
}

function Line({ speaker, text }: { speaker: string; text: string }) {
  return (
    <p>
      <span className="block text-xs text-muted">{speaker}</span> {text}
    </p>
  );
}
