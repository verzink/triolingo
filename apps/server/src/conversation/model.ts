export type ConversationMessage = { role: "user" | "assistant" | "system"; content: string };

export type ConversationRequest = {
  system: string;
  messages: ConversationMessage[];
  signal: AbortSignal;
};

export type ConversationModel = { reply(request: ConversationRequest): AsyncIterable<string> };
