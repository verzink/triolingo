import Anthropic from "@anthropic-ai/sdk";
import type { PartnerModelId } from "@triolingo/shared/models";
import { createChatReviewer } from "./analysis/chat-review";
import { type Reviewer, createClaudeReviewer } from "./analysis/review";
import type { Config } from "./config";
import { type Fetch, createChatConversation } from "./conversation/chat-completions";
import { createClaudeConversation } from "./conversation/claude";
import type { ConversationModel } from "./conversation/model";

export type ByModel<T> = Record<PartnerModelId, T | null>;

export type Partners = {
  conversations: ByModel<ConversationModel>;
  reviewers: ByModel<Reviewer>;
};

export function createPartners(
  { anthropicApiKey, openaiApiKey }: Pick<Config, "anthropicApiKey" | "openaiApiKey">,
  fetchChat: Fetch = fetch,
): Partners {
  const claude = anthropicApiKey === null ? null : new Anthropic({ apiKey: anthropicApiKey });
  // Sol talks and Astra writes the feedback, the way Sonnet and Opus split the work for Claude.
  const sol = openaiApiKey === null ? null : { apiKey: openaiApiKey, model: "gpt-6.2-sol" };
  const astra = openaiApiKey === null ? null : { apiKey: openaiApiKey, model: "gpt-6.2-astra" };
  return {
    conversations: {
      "gpt-6-astra": sol === null ? null : createChatConversation(sol, fetchChat),
      "claude-sonnet-5-5": claude === null ? null : createClaudeConversation(claude),
    },
    reviewers: {
      "gpt-6-astra": astra === null ? null : createChatReviewer(astra, fetchChat),
      "claude-sonnet-5-5": claude === null ? null : createClaudeReviewer(claude),
    },
  };
}

export function availableModels(models: ByModel<unknown>): Record<PartnerModelId, boolean> {
  return {
    "gpt-6-astra": models["gpt-6-astra"] !== null,
    "claude-sonnet-5-5": models["claude-sonnet-5-5"] !== null,
  };
}
