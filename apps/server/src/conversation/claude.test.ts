import { expect, test } from "bun:test";
import Anthropic, { APIUserAbortError } from "@anthropic-ai/sdk";
import { replayingClient } from "../test-claude";
import { type ConversationMessage, createClaudeConversation } from "./claude";

const recordedStream = await Bun.file(new URL("./claude.fixture.sse", import.meta.url)).text();

const recordedStop = '"stop_reason":"end_turn","stop_sequence":null,"stop_details":null';

const system = "Your name is Marta. Speak only Spanish.";
const messages: ConversationMessage[] = [{ role: "user", content: "¿Y si vamos a Valencia?" }];

function replyTo(client: Anthropic, signal = new AbortController().signal) {
  const conversation = createClaudeConversation(client);
  return Array.fromAsync(conversation.reply({ system, messages, signal }));
}

function streamStoppedBy(stop: string): string {
  return recordedStream.replace(recordedStop, stop);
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

test("a refusal fails the reply and names its category", () => {
  const { client } = replayingClient(
    streamStoppedBy(
      '"stop_reason":"refusal","stop_sequence":null,"stop_details":{"type":"refusal","category":"cyber","explanation":null}',
    ),
  );

  expect(replyTo(client)).rejects.toEqual(new Error("Claude refused to reply (category: cyber)"));
});

test("a reply cut off at the token limit fails", () => {
  const { client } = replayingClient(
    streamStoppedBy('"stop_reason":"max_tokens","stop_sequence":null,"stop_details":null'),
  );

  expect(replyTo(client)).rejects.toEqual(new Error("The reply was cut off at the token limit"));
});

async function readSlowly(client: Anthropic): Promise<string[]> {
  const texts: string[] = [];
  const conversation = createClaudeConversation(client);
  for await (const text of conversation.reply({
    system,
    messages,
    signal: new AbortController().signal,
  })) {
    texts.push(text);
    await Bun.sleep(10);
  }
  return texts;
}

test("an error that arrives while the text is still being passed on fails the reply", () => {
  const { client } = replayingClient(
    `${recordedStream.slice(0, recordedStream.indexOf("event: content_block_stop"))}event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n`,
  );

  expect(readSlowly(client)).rejects.toThrow("Overloaded");
});

test("a reply with an aborted signal fails without sending a request", () => {
  const { client, requests } = replayingClient(recordedStream);

  expect(replyTo(client, AbortSignal.abort())).rejects.toThrow(APIUserAbortError);
  expect(requests).toEqual([]);
});
