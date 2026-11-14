import { useQuery } from "@tanstack/react-query";
import { Play, RotateCcw, Square } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import { settingsQuery } from "../api/queries";
import { Conversation } from "../conversation/context";
import { conversationStatus } from "../conversation/machine";

const hero =
  "inline-flex h-14 items-center justify-center gap-3 rounded-2xl border border-lavender/70 bg-linear-to-b from-pill to-selected px-11 text-lg font-semibold text-white shadow-glow transition-colors hover:border-lavender hover:to-accent/70";
const end =
  "inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-white/15 bg-raised/70 px-7 font-semibold text-ink transition-colors hover:border-white/30 hover:bg-pill aria-disabled:cursor-not-allowed aria-disabled:text-muted aria-disabled:hover:border-white/15 aria-disabled:hover:bg-raised/70";

function singleClick(press: () => void) {
  return (event: MouseEvent) => {
    if (event.detail < 2) {
      press();
    }
  };
}

function ignoreHeldKey(event: KeyboardEvent) {
  if (event.repeat) {
    event.preventDefault();
  }
}

export function MainButton() {
  const status = Conversation.useSelector(conversationStatus);
  const canEnd = Conversation.useSelector((snapshot) => snapshot.can({ type: "END" }));
  const conversation = Conversation.useActorRef();
  const { data: settings } = useQuery(settingsQuery);

  if (status === "idle" || status === "ended") {
    return (
      <button
        type="button"
        className={hero}
        onKeyDown={ignoreHeldKey}
        onClick={singleClick(() =>
          conversation.send({ type: "START", microphoneId: settings?.microphoneId ?? null }),
        )}
      >
        <Play aria-hidden className="size-5 fill-current" />
        {status === "idle" ? "Start practice" : "Start again"}
      </button>
    );
  }
  if (status === "saveFailed") {
    return (
      <button
        type="button"
        className={hero}
        onKeyDown={ignoreHeldKey}
        onClick={singleClick(() => conversation.send({ type: "RETRY" }))}
      >
        <RotateCcw aria-hidden className="size-5" />
        Try again
      </button>
    );
  }
  return (
    <button
      type="button"
      className={end}
      aria-disabled={!canEnd}
      onKeyDown={ignoreHeldKey}
      onClick={singleClick(() => conversation.send({ type: "END" }))}
    >
      <Square aria-hidden className="size-3.5 fill-current" />
      End
    </button>
  );
}
