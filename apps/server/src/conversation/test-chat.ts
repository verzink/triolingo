import type { ChatApi, Fetch } from "./chat-completions";

type Delta = { content?: string; refusal?: string };

export const astraApi: ChatApi = { apiKey: "openai-test-key", model: "gpt-6-astra" };

function chunk(choices: object[]): string {
  const data = {
    id: "chatcmpl-El8pxaSEBNoslM2t2NzsPVLou0i6c",
    object: "chat.completion.chunk",
    created: 1794904093,
    model: "gpt-6-astra",
    service_tier: "default",
    system_fingerprint: null,
    choices,
  };
  return `data: ${JSON.stringify(data)}\n\n`;
}

export function textDeltas(text: string): Delta[] {
  return (text.match(/[\s\S]{1,12}/g) ?? []).map((content) => ({ content }));
}

export function chatStream(deltas: Delta[], finishReason = "stop"): string {
  return [
    chunk([
      { index: 0, delta: { role: "assistant", content: "", refusal: null }, finish_reason: null },
    ]),
    ...deltas.map((delta) => chunk([{ index: 0, delta, finish_reason: null }])),
    chunk([{ index: 0, delta: {}, finish_reason: finishReason }]),
    "data: [DONE]\n\n",
  ].join("");
}

export function replaying(respond: () => Response) {
  const requests: Request[] = [];
  const fetchChat: Fetch = async (url, init) => {
    init.signal?.throwIfAborted();
    requests.push(new Request(url, init));
    return respond();
  };
  return { fetchChat, requests };
}

export function replayingStream(stream: string) {
  return replaying(
    () => new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
  );
}
