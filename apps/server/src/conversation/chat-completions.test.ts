import { describe, expect, test } from "bun:test";
import { type Fetch, createChatConversation } from "./chat-completions";
import type { ConversationMessage } from "./model";
import { astraApi, replaying, replayingStream } from "./test-chat";

const recordedStream = await Bun.file(new URL("./openai.fixture.sse", import.meta.url)).text();

const system = "Your name is Marta. Speak only Spanish.";
const messages: ConversationMessage[] = [
  { role: "user", content: "¿Y si vamos a Valencia?" },
  { role: "assistant", content: "¡Me encanta Valencia! ¿Cuándo?" },
  { role: "user", content: "El sábado, creo." },
];

function reply(fetchChat: Fetch, signal = new AbortController().signal) {
  return createChatConversation(astraApi, fetchChat).reply({ system, messages, signal });
}

function stoppedBy(reason: string): string {
  return recordedStream.replace('"finish_reason":"stop"', `"finish_reason":"${reason}"`);
}

describe("createChatConversation", () => {
  test("yields only the text deltas", async () => {
    const { fetchChat } = replayingStream(recordedStream);

    expect(await Array.fromAsync(reply(fetchChat))).toEqual(["¡", "El", " sábado"]);
  });

  test("posts a short low-effort streaming request with the system prompt first", async () => {
    const { fetchChat, requests } = replayingStream(recordedStream);

    await Array.fromAsync(reply(fetchChat));

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer openai-test-key");
    expect(await requests[0]?.json()).toEqual({
      model: "gpt-6-astra",
      messages: [{ role: "system", content: system }, ...messages],
      stream: true,
      reasoning_effort: "low",
      max_completion_tokens: 2000,
    });
  });

  test("a reply cut off at the token limit fails", async () => {
    const { fetchChat } = replayingStream(stoppedBy("length"));

    expect(Array.fromAsync(reply(fetchChat))).rejects.toEqual(
      new Error("Reply hit the token limit"),
    );
  });

  test("a reply stopped by the content filter fails as a refusal", async () => {
    const { fetchChat } = replayingStream(stoppedBy("content_filter"));

    expect(Array.fromAsync(reply(fetchChat))).rejects.toEqual(
      new Error("gpt-6-astra refused to reply"),
    );
  });

  test("a stream error fails the reply mid-read", async () => {
    const stop = recordedStream.lastIndexOf(
      "data: ",
      recordedStream.indexOf('"finish_reason":"stop"'),
    );
    const { fetchChat } = replayingStream(
      `${recordedStream.slice(0, stop)}data: {"error":{"message":"Overloaded","type":"server_error"}}\n\n`,
    );
    const deltas: string[] = [];

    const reading = (async () => {
      for await (const delta of reply(fetchChat)) {
        deltas.push(delta);
      }
    })();

    expect(await reading.catch((error: unknown) => error)).toEqual(new Error("Overloaded"));
    expect(deltas).toEqual(["¡", "El", " sábado"]);
  });

  test.each([
    [
      "the OpenAI error message",
      Response.json(
        {
          error: {
            message: "Unsupported value: 'reasoning_effort'",
            type: "invalid_request_error",
          },
        },
        { status: 400 },
      ),
      "400: Unsupported value: 'reasoning_effort'",
    ],
    [
      "the status text for a body that isn't JSON",
      new Response("<html>Bad gateway</html>", { status: 502, statusText: "Bad Gateway" }),
      "502: Bad Gateway",
    ],
  ])("an error status fails with %s", async (_, response, message) => {
    const { fetchChat } = replaying(() => response);

    expect(Array.fromAsync(reply(fetchChat))).rejects.toEqual(
      new Error(`gpt-6-astra request failed with status ${message}`),
    );
  });

  test("an aborted signal fails without sending a request", async () => {
    const { fetchChat, requests } = replayingStream(recordedStream);

    expect(Array.fromAsync(reply(fetchChat, AbortSignal.abort()))).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(requests).toEqual([]);
  });
});
