import { describe, expect, test } from "bun:test";
import * as z from "zod";
import type { Fetch } from "../conversation/chat-completions";
import {
  astraApi,
  chatStream,
  replaying,
  replayingStream,
  textDeltas,
} from "../conversation/test-chat";
import { createChatReviewer } from "./chat-review";
import { reviewJsonSchema } from "./review";
import { sampleReview } from "./test-review";

const system = "You review a recorded conversation between a learner and a conversation partner.";
const message = "Transcript:\nU1: It was great, I go to the beach with my sister.";

const reviewJson = JSON.stringify(sampleReview);
const firstHalf = reviewJson.slice(0, reviewJson.indexOf("keeps coming back"));

function reviewOf(fetchChat: Fetch) {
  return createChatReviewer(astraApi, fetchChat).review({ system, message });
}

describe("createChatReviewer", () => {
  test("parses a review streamed in small pieces", async () => {
    const { fetchChat } = replayingStream(chatStream(textDeltas(reviewJson)));

    expect(await reviewOf(fetchChat)).toEqual(sampleReview);
  });

  test("streams one medium-effort request with the strict review schema", async () => {
    const { fetchChat, requests } = replayingStream(chatStream(textDeltas(reviewJson)));

    await reviewOf(fetchChat);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer openai-test-key");
    expect(await requests[0]?.json()).toEqual({
      model: "gpt-6-astra",
      messages: [
        { role: "system", content: system },
        { role: "user", content: message },
      ],
      stream: true,
      reasoning_effort: "medium",
      max_completion_tokens: 64_000,
      response_format: {
        type: "json_schema",
        json_schema: { name: "review", strict: true, schema: reviewJsonSchema },
      },
    });
  });

  test("a review cut off at the token limit fails", async () => {
    const { fetchChat } = replayingStream(chatStream(textDeltas(firstHalf), "length"));

    expect(reviewOf(fetchChat)).rejects.toEqual(new Error("Review hit the token limit"));
  });

  test.each([
    ["a refusal", chatStream([{ refusal: "I can't help with reviewing this conversation." }])],
    ["the content filter", chatStream(textDeltas(firstHalf), "content_filter")],
  ])("%s fails the review", async (_, stream) => {
    const { fetchChat } = replayingStream(stream);

    expect(reviewOf(fetchChat)).rejects.toEqual(new Error("gpt-6-astra refused to review"));
  });

  test("an error status fails with the OpenAI error message", async () => {
    const { fetchChat } = replaying(() =>
      Response.json(
        {
          error: {
            message: "Invalid schema for response_format 'review'",
            type: "invalid_request_error",
          },
        },
        { status: 400 },
      ),
    );

    expect(reviewOf(fetchChat)).rejects.toEqual(
      new Error(
        "gpt-6-astra request failed with status 400: Invalid schema for response_format 'review'",
      ),
    );
  });

  test("a review that breaks the schema fails", async () => {
    const broken = reviewJson.replace('"severity":"high"', '"severity":"critical"');
    const { fetchChat } = replayingStream(chatStream(textDeltas(broken)));

    expect(reviewOf(fetchChat)).rejects.toThrow(z.ZodError);
  });
});
