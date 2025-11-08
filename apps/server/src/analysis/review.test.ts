import { expect, test } from "bun:test";
import type Anthropic from "@anthropic-ai/sdk";
import { reviewSchema } from "@triolingo/shared/review";
import * as z from "zod";
import { replayingClient } from "../test-claude";
import { createClaudeReviewer } from "./review";
import { sampleReview } from "./test-review";

type StreamEvent = Anthropic.Beta.BetaRawMessageStreamEvent;
type Stop = Partial<Anthropic.Beta.BetaRawMessageDeltaEvent["delta"]>;

const system = "You review a recorded conversation between a learner and a conversation partner.";
const message = "Transcript:\nU1: It was great, I go to the beach with my sister.";

const chunkLength = 300;
const reviewJson = JSON.stringify(sampleReview);
const midSentence = reviewJson.indexOf("keeps coming back");
const firstHalf = reviewJson.slice(0, midSentence);
const secondHalf = reviewJson.slice(midSentence);

const messageStart: StreamEvent = {
  type: "message_start",
  message: {
    id: "msg_011CfqTn4Wm8YdQh2Rk5Xs9B",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [],
    container: null,
    context_management: null,
    diagnostics: null,
    stop_reason: null,
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 4180,
      output_tokens: 6,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 },
      fallback_credit: null,
      inference_geo: "global",
      iterations: null,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: "standard",
      speed: null,
    },
  },
};

const thinkingBlock: StreamEvent[] = [
  {
    type: "content_block_start",
    index: 0,
    content_block: { type: "thinking", thinking: "", signature: "" },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "signature_delta", signature: "EpoCCkgIDBACGAIqQJ7vX3mZq8RfT2nW" },
  },
  { type: "content_block_stop", index: 0 },
];

const fallbackBlock: StreamEvent[] = [
  {
    type: "content_block_start",
    index: 2,
    content_block: {
      type: "fallback",
      from: { model: "claude-opus-5-5" },
      to: { model: "claude-opus-4-8" },
      trigger: { type: "refusal", category: "cyber" },
    },
  },
  { type: "content_block_stop", index: 2 },
];

function chunks(text: string): string[] {
  return Array.from({ length: Math.ceil(text.length / chunkLength) }, (_, index) =>
    text.slice(index * chunkLength, (index + 1) * chunkLength),
  );
}

function textBlock(index: number, text: string): StreamEvent[] {
  return [
    {
      type: "content_block_start",
      index,
      content_block: { type: "text", text: "", citations: null },
    },
    ...chunks(text).map((chunk): StreamEvent => ({
      type: "content_block_delta",
      index,
      delta: { type: "text_delta", text: chunk },
    })),
    { type: "content_block_stop", index },
  ];
}

function messageEnd(stop: Stop): StreamEvent[] {
  return [
    {
      type: "message_delta",
      delta: {
        stop_reason: "end_turn",
        stop_sequence: null,
        stop_details: null,
        container: null,
        ...stop,
      },
      context_management: null,
      usage: {
        input_tokens: 4180,
        output_tokens: 2210,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
        fallback_credit: null,
        iterations: null,
        output_tokens_details: { thinking_tokens: 1530 },
        server_tool_use: null,
      },
    },
    { type: "message_stop" },
  ];
}

function opusStream(answer: StreamEvent[], stop: Stop = {}): string {
  return [messageStart, ...thinkingBlock, ...answer, ...messageEnd(stop)]
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
}

const reviewStream = opusStream(textBlock(1, reviewJson));

function reviewOf(client: Anthropic) {
  return createClaudeReviewer(client).review({ system, message });
}

async function reviewRequests(): Promise<Request[]> {
  const { client, requests } = replayingClient(reviewStream);
  await reviewOf(client);
  return requests;
}

function objectsIn(value: unknown): object[] {
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return [value, ...Object.values(value).flatMap(objectsIn)];
}

function hasProperties(node: object): node is { properties: object } {
  return "properties" in node && typeof node.properties === "object" && node.properties !== null;
}

test("a review streamed after a thinking block comes back parsed", async () => {
  const { client } = replayingClient(reviewStream);

  expect(await reviewOf(client)).toEqual(sampleReview);
});

test("a review split by a mid-answer fallback is joined back together", async () => {
  const { client } = replayingClient(
    opusStream([...textBlock(1, firstHalf), ...fallbackBlock, ...textBlock(3, secondHalf)]),
  );

  expect(await reviewOf(client)).toEqual(sampleReview);
});

test("a review is one streamed request to Opus at high effort, with server-side fallbacks", async () => {
  const requests = await reviewRequests();

  expect(requests).toHaveLength(1);
  const request = requests.at(0);
  expect(request?.method).toBe("POST");
  expect(request?.headers.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
  expect(await request?.json()).toEqual({
    model: "claude-opus-5-5",
    max_tokens: 64_000,
    output_config: { effort: "high", format: { type: "json_schema", schema: expect.any(Object) } },
    fallbacks: "default",
    system,
    messages: [{ role: "user", content: message }],
    stream: true,
  });
});

test("the schema sent with a review requires every field, has real enums, closed objects and no integer bounds", async () => {
  const [request] = await reviewRequests();
  const body: unknown = await request?.json();
  const mistake = reviewSchema.shape.mistakes.element.shape;

  expect(body).toMatchObject({
    output_config: {
      format: {
        schema: {
          required: Object.keys(reviewSchema.shape),
          properties: {
            mistakes: {
              items: {
                properties: {
                  category: { enum: mistake.category.options },
                  severity: { enum: mistake.severity.options },
                },
              },
            },
            speakingLevel: { enum: reviewSchema.shape.speakingLevel.options },
          },
        },
      },
    },
  });
  const objects = objectsIn(body);
  for (const schema of objects.filter(hasProperties)) {
    expect(schema).toMatchObject({
      required: Object.keys(schema.properties),
      additionalProperties: false,
    });
  }
  expect(objects.filter((node) => "minimum" in node || "maximum" in node)).toEqual([]);
});

test("a refusal fails the review and names its category", () => {
  const { client } = replayingClient(
    opusStream(textBlock(1, firstHalf), {
      stop_reason: "refusal",
      stop_details: {
        type: "refusal",
        category: "bio",
        explanation: null,
        fallback_credit_token: null,
        fallback_has_prefill_claim: null,
        recommended_model: null,
      },
    }),
  );

  expect(reviewOf(client)).rejects.toEqual(
    new Error("Claude refused to review the conversation (category: bio)"),
  );
});

test("a review cut off at the token limit fails", () => {
  const { client } = replayingClient(
    opusStream(textBlock(1, firstHalf), { stop_reason: "max_tokens" }),
  );

  expect(reviewOf(client)).rejects.toEqual(new Error("The review was cut off at the token limit"));
});

test("a review that breaks the schema fails", () => {
  const { client } = replayingClient(
    opusStream(textBlock(1, reviewJson.replace('"severity":"high"', '"severity":"critical"'))),
  );

  expect(reviewOf(client)).rejects.toThrow(z.ZodError);
});
