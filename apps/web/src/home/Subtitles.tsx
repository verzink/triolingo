import type { LanguageCode } from "@triolingo/shared/languages";
import { Captions, CaptionsOff } from "lucide-react";
import { Conversation } from "../conversation/context";
import { glassCard } from "../ui/glass-card";

export function SubtitlesToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const Icon = on ? Captions : CaptionsOff;
  return (
    <button
      type="button"
      aria-pressed={on}
      className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-raised/50 px-3.5 py-1.5 font-medium transition-colors hover:text-ink aria-pressed:border-accent-bright/50 aria-pressed:bg-selected/60 aria-pressed:text-ink forced-colors:aria-pressed:border-[Highlight]"
      onClick={onToggle}
    >
      <Icon aria-hidden className="size-4" />
      Subtitles
    </button>
  );
}

export function Subtitles() {
  const partnerName = Conversation.useSelector(({ context }) => context.session?.partnerName ?? "");
  const language = Conversation.useSelector(({ context }) => context.session?.practiceLanguage);
  const partnerText = Conversation.useSelector(({ context }) => context.partnerText);
  const learnerText = Conversation.useSelector(({ context }) => context.learnerText);

  if (partnerText === "" && learnerText === "") {
    return null;
  }
  return (
    <div className={`w-full max-w-2xl space-y-3 px-6 py-4 text-left ${glassCard}`}>
      {partnerText !== "" && (
        <Line speaker={partnerName} text={partnerText} language={language} tone="text-accent-ink" />
      )}
      {learnerText !== "" && (
        <Line speaker="You" text={learnerText} language={language} tone="text-sky" />
      )}
    </div>
  );
}

function Line({
  speaker,
  text,
  language,
  tone,
}: {
  speaker: string;
  text: string;
  language: LanguageCode | undefined;
  tone: string;
}) {
  return (
    <p className="text-lg/relaxed">
      <span className={`block text-sm font-semibold ${tone}`}>{speaker}</span>{" "}
      <span lang={language}>{text}</span>
    </p>
  );
}
