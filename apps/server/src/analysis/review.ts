import type Anthropic from "@anthropic-ai/sdk";
import { type Review, reviewSchema } from "@triolingo/shared/review";
import * as z from "zod";

export type ReviewRequest = { system: string; message: string };

export type Reviewer = { review(request: ReviewRequest): Promise<Review> };

const reviewFormat = {
  type: "json_schema",
  schema: z.toJSONSchema(reviewSchema, {
    override: ({ jsonSchema }) => {
      if (jsonSchema.type === "integer") {
        delete jsonSchema.minimum;
        delete jsonSchema.maximum;
      }
    },
  }),
} satisfies Anthropic.Beta.BetaJSONOutputFormat;

function reviewParams(system: string, message: string) {
  return {
    model: "claude-opus-5-5",
    max_tokens: 64_000,
    output_config: { effort: "high", format: reviewFormat },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system,
    messages: [{ role: "user", content: message }],
  } satisfies Anthropic.Beta.MessageCreateParams;
}

function checkStop({ stop_reason, stop_details }: Anthropic.Beta.BetaMessage): void {
  if (stop_reason === "refusal") {
    throw new Error(
      `Claude refused to review the conversation (category: ${stop_details?.category ?? "none"})`,
    );
  }
  if (stop_reason === "max_tokens") {
    throw new Error("The review was cut off at the token limit");
  }
}

function replyText({ content }: Anthropic.Beta.BetaMessage): string {
  return content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
}

export function createClaudeReviewer(client: Anthropic): Reviewer {
  return {
    async review({ system, message }) {
      const reply = await client.beta.messages.stream(reviewParams(system, message)).finalMessage();
      checkStop(reply);
      return reviewSchema.parse(JSON.parse(replyText(reply)));
    },
  };
}
