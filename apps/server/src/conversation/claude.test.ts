import { expect, test } from "bun:test";
import Anthropic from "@anthropic-ai/sdk";
import { type ConversationMessage, createClaudeConversation } from "./claude";

const recordedStream = await Bun.file(new URL("./claude.fixture.sse", import.meta.url)).text();

const system = "Your name is Marta. Speak only Spanish.";
const messages: ConversationMessage[] = [{ role: "user", content: "¿Y si vamos a Valencia?" }];

function replayingClient(stream: string) {
  const requests: Request[] = [];
  const client = new Anthropic({
    apiKey: "test",
    fetch: (input, init) => {
      requests.push(
        input instanceof Request ? new Request(input, init) : new Request(String(input), init),
      );
      return Promise.resolve(
        new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
      );
    },
  });
  return { client, requests };
}

function replyTo(client: Anthropic) {
  const conversation = createClaudeConversation(client);
  return Array.fromAsync(
    conversation.reply({ system, messages, signal: new AbortController().signal }),
  );
}

test("a reply yields the text deltas of the stream", async () => {
  const { client } = replayingClient(recordedStream);

  expect(await replyTo(client)).toEqual(["Me parece una idea gen", "ial,"]);
});

test("a reply asks for the partner model with cached, low-effort, fallback-enabled settings", async () => {
  const { client, requests } = replayingClient(recordedStream);

  await replyTo(client);

  expect(requests).toHaveLength(1);
  expect(requests[0]?.headers.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
  expect(await requests[0]?.json()).toEqual({
    model: "claude-sonnet-5-5",
    max_tokens: 300,
    thinking: { type: "between_tools" },
    output_config: { effort: "low" },
    cache_control: { type: "ephemeral" },
    fallbacks: "default",
    system,
    messages,
    stream: true,
  });
});
