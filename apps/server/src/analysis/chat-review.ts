import { reviewSchema } from "@triolingo/shared/review";
import { type ChatApi, type Fetch, streamChat } from "../conversation/chat-completions";
import { type ReviewRequest, type Reviewer, reviewJsonSchema } from "./review";

function reviewParams({ system, message }: ReviewRequest) {
  return {
    messages: [
      { role: "system", content: system },
      { role: "user", content: message },
    ],
    reasoning_effort: "medium",
    max_completion_tokens: 64_000,
    response_format: {
      type: "json_schema",
      json_schema: { name: "review", strict: true, schema: reviewJsonSchema },
    },
  };
}

export function createChatReviewer(api: ChatApi, fetchChat: Fetch): Reviewer {
  return {
    async review(request) {
      const text = await Array.fromAsync(
        streamChat(api, "Review", reviewParams(request), fetchChat),
      );
      return reviewSchema.parse(JSON.parse(text.join("")));
    },
  };
}
