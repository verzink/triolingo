import { describe, expect, test } from "bun:test";
import type Anthropic from "@anthropic-ai/sdk";
import { reviewSchema } from "@triolingo/shared/review";
import * as z from "zod";
import { replayingClient } from "../test-claude";
import { createClaudeReviewer } from "./review";
import { sampleReview } from "./test-review";

type StreamEvent = { type: string } & Record<string, unknown>;

const system = "You review a recorded conversation between a learner and a conversation partner.";
const message = "Transcript:\nU1: It was great, I go to the beach with my sister.";

const reviewJson = JSON.stringify(sampleReview);
const midSentence = reviewJson.indexOf("keeps coming back");
const firstHalf = reviewJson.slice(0, midSentence);
const secondHalf = reviewJson.slice(midSentence);

const thinkingBlock: StreamEvent[] = [
  {
    type: "content_block_start",
    index: 0,
    content_block: { type: "thinking", thinking: "", signature: "" },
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

function textBlock(index: number, text: string): StreamEvent[] {
  const deltas = text.match(/[\s\S]{1,300}/g) ?? [];
  return [
    { type: "content_block_start", index, content_block: { type: "text", text: "" } },
    ...deltas.map((chunk) => ({
      type: "content_block_delta",
      index,
      delta: { type: "text_delta", text: chunk },
    })),
    { type: "content_block_stop", index },
  ];
}

function opusStream(answer: StreamEvent[], stop: Record<string, unknown> = {}): string {
  const usage = { input_tokens: 4180, output_tokens: 2210 };
  const events: StreamEvent[] = [
    {
      type: "message_start",
      message: {
        id: "msg_011CfqTn4Wm8YdQh2Rk5Xs9B",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage,
      },
    },
    ...thinkingBlock,
    ...answer,
    { type: "message_delta", delta: { stop_reason: "end_turn", ...stop }, usage },
    { type: "message_stop" },
  ];
  return events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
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

async function sentSchema(): Promise<unknown> {
  const [request] = await reviewRequests();
  return request?.json();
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

describe("createClaudeReviewer", () => {
  test("parses a review streamed after a thinking block", async () => {
    const { client } = replayingClient(reviewStream);

    expect(await reviewOf(client)).toEqual(sampleReview);
  });

  test("joins a review split by a fallback", async () => {
    const { client } = replayingClient(
      opusStream([...textBlock(1, firstHalf), ...fallbackBlock, ...textBlock(3, secondHalf)]),
    );

    expect(await reviewOf(client)).toEqual(sampleReview);
  });

  test("streams one request to Opus at high effort, with fallbacks", async () => {
    const requests = await reviewRequests();

    expect(requests).toHaveLength(1);
    const request = requests.at(0);
    expect(request?.method).toBe("POST");
    expect(request?.headers.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
    expect(await request?.json()).toEqual({
      model: "claude-opus-5-5",
      max_tokens: 64_000,
      output_config: {
        effort: "high",
        format: { type: "json_schema", schema: expect.any(Object) },
      },
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: message }],
      stream: true,
    });
  });

  describe("the schema sent with the request", () => {
    test("requires every field and has real enums", async () => {
      const mistake = reviewSchema.shape.mistakes.element.shape;

      expect(await sentSchema()).toMatchObject({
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
    });

    test("closes every object and has no integer bounds", async () => {
      const nodes = objectsIn(await sentSchema());

      for (const schema of nodes.filter(hasProperties)) {
        expect(schema).toMatchObject({
          required: Object.keys(schema.properties),
          additionalProperties: false,
        });
      }
      expect(nodes.filter((node) => "minimum" in node || "maximum" in node)).toEqual([]);
    });
  });

  test("a refusal fails the review and names its category", async () => {
    const stop = { stop_reason: "refusal", stop_details: { type: "refusal", category: "bio" } };
    const { client } = replayingClient(opusStream(textBlock(1, firstHalf), stop));

    expect(reviewOf(client)).rejects.toEqual(new Error("Claude refused to review (category: bio)"));
  });

  test("a review cut off at the token limit fails", async () => {
    const { client } = replayingClient(
      opusStream(textBlock(1, firstHalf), { stop_reason: "max_tokens" }),
    );

    expect(reviewOf(client)).rejects.toEqual(new Error("Review hit the token limit"));
  });

  test("a review that breaks the schema fails", async () => {
    const { client } = replayingClient(
      opusStream(textBlock(1, reviewJson.replace('"severity":"high"', '"severity":"critical"'))),
    );

    expect(reviewOf(client)).rejects.toThrow(z.ZodError);
  });
});
