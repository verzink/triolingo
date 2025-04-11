import type Anthropic from "@anthropic-ai/sdk";

export type ConversationMessage = Anthropic.Beta.BetaMessageParam;

export type ConversationRequest = {
  system: string;
  messages: ConversationMessage[];
  signal: AbortSignal;
};

export type ConversationModel = { reply(request: ConversationRequest): AsyncIterable<string> };

function partnerParams(system: string, messages: ConversationMessage[]) {
  return {
    model: "claude-sonnet-5-5",
    max_tokens: 300,
    thinking: { type: "between_tools" },
    output_config: { effort: "low" },
    cache_control: { type: "ephemeral" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system,
    messages,
  } satisfies Anthropic.Beta.MessageCreateParams;
}

export function createClaudeConversation(client: Anthropic): ConversationModel {
  return {
    async *reply({ system, messages, signal }) {
      const stream = client.beta.messages.stream(partnerParams(system, messages), { signal });
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield event.delta.text;
        } else if (event.type === "message_delta" && event.delta.stop_reason === "refusal") {
          throw new Error("Claude refused to reply");
        }
      }
    },
  };
}
