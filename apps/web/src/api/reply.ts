import { type ReplyEvent, type ReplyRequest, replyEventSchema } from "@triolingo/shared/reply";
import { fetchOk } from "./client";
import { readEventData } from "./sse";

export async function* streamReply(
  sessionId: string,
  request: ReplyRequest,
  signal: AbortSignal,
): AsyncGenerator<ReplyEvent> {
  const response = await fetchOk(`/api/sessions/${sessionId}/reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (response.body === null) {
    throw new Error("The reply has no body");
  }
  for await (const data of readEventData(response.body)) {
    yield replyEventSchema.parse(JSON.parse(data));
  }
}
