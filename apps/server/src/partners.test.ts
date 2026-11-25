import { describe, expect, test } from "bun:test";
import { sampleReview } from "./analysis/test-review";
import { chatStream, replayingStream, textDeltas } from "./conversation/test-chat";
import { availableModels, createPartners } from "./partners";
import { allAvailable } from "./test-app";

const keys = { anthropicApiKey: "anthropic-test-key", openaiApiKey: "openai-test-key" };

function availability(given: Parameters<typeof createPartners>[0]) {
  const { conversations, reviewers } = createPartners(given);
  return { conversations: availableModels(conversations), reviewers: availableModels(reviewers) };
}

describe("createPartners", () => {
  test("every model with a key talks and writes the feedback", () => {
    expect(availability(keys)).toEqual({ conversations: allAvailable, reviewers: allAvailable });
  });

  test("a model without its key is left out of both", () => {
    const withoutAstra = { ...allAvailable, "gpt-6-astra": false };
    const withoutClaude = { ...allAvailable, "claude-sonnet-5-5": false };

    expect(availability({ ...keys, openaiApiKey: null })).toEqual({
      conversations: withoutAstra,
      reviewers: withoutAstra,
    });
    expect(availability({ ...keys, anthropicApiKey: null })).toEqual({
      conversations: withoutClaude,
      reviewers: withoutClaude,
    });
  });

  test("GPT-6.2 Sol replies and GPT-6.2 Astra writes the feedback through the OpenAI API", async () => {
    const { fetchChat, requests } = replayingStream(
      chatStream(textDeltas(JSON.stringify(sampleReview))),
    );
    const { conversations, reviewers } = createPartners(keys, fetchChat);
    const conversation = conversations["gpt-6-astra"];
    const reviewer = reviewers["gpt-6-astra"];
    if (conversation === null || reviewer === null) {
      throw new Error("GPT-6.2 is missing");
    }

    const signal = new AbortController().signal;
    await Array.fromAsync(conversation.reply({ system: "Be brief.", messages: [], signal }));
    await reviewer.review({ system: "Review it.", message: "Transcript:" });

    expect(requests.map((request) => [request.url, request.headers.get("authorization")])).toEqual([
      ["https://api.openai.com/v1/chat/completions", "Bearer openai-test-key"],
      ["https://api.openai.com/v1/chat/completions", "Bearer openai-test-key"],
    ]);
    expect(await Promise.all(requests.map((request) => request.json()))).toMatchObject([
      { model: "gpt-6.2-sol", reasoning_effort: "low" },
      { model: "gpt-6.2-astra", reasoning_effort: "medium" },
    ]);
  });
});
