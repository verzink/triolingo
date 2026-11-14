import { useQuery } from "@tanstack/react-query";
import type { MouseEvent } from "react";
import { settingsQuery } from "../api/queries";
import { Conversation } from "../conversation/context";
import { conversationStatus } from "../conversation/machine";

const round = "size-20 rounded-full text-sm font-medium";
const filled = `${round} border border-transparent bg-accent text-canvas`;
const quiet = `${round} border border-line bg-surface text-ink aria-disabled:text-muted`;

function singleClick(press: () => void) {
  return (event: MouseEvent) => {
    if (event.detail < 2) {
      press();
    }
  };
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
        className={filled}
        onClick={singleClick(() =>
          conversation.send({ type: "START", microphoneId: settings?.microphoneId ?? null }),
        )}
      >
        Start
      </button>
    );
  }
  if (status === "saveFailed") {
    return (
      <button
        type="button"
        className={filled}
        onClick={singleClick(() => conversation.send({ type: "RETRY" }))}
      >
        Try again
      </button>
    );
  }
  return (
    <button
      type="button"
      className={quiet}
      aria-disabled={!canEnd}
      onClick={singleClick(() => conversation.send({ type: "END" }))}
    >
      End
    </button>
  );
}
