import { type CallbackActorLogic, type EventObject, fromCallback } from "xstate";
import { streamReply } from "../api/reply";
import type { PartnerReplyEvent, ReplyInput } from "./machine";
import { takeSentences } from "./sentences";

export const replyActor: CallbackActorLogic<EventObject, ReplyInput> = fromCallback(
  ({ input, sendBack }) => {
    const controller = new AbortController();
    const send: (event: PartnerReplyEvent) => void = sendBack;
    streamSentences(input, controller.signal, send).catch(() => send({ type: "REPLY_FAILED" }));
    return () => controller.abort();
  },
);

async function streamSentences(
  { sessionId, language, request }: ReplyInput,
  signal: AbortSignal,
  send: (event: PartnerReplyEvent) => void,
): Promise<void> {
  let rest = "";
  for await (const event of streamReply(sessionId, request, signal)) {
    if (event.type === "error") {
      send({ type: "REPLY_FAILED" });
      return;
    }
    if (event.type === "done") {
      const last = rest.trim();
      if (last !== "") {
        send({ type: "REPLY_SENTENCE", text: last });
      }
      send({ type: "REPLY_DONE" });
      return;
    }
    const taken = takeSentences(rest + event.text, language);
    rest = taken.rest;
    for (const text of taken.sentences) {
      send({ type: "REPLY_SENTENCE", text });
    }
  }
  send({ type: "REPLY_FAILED" });
}
