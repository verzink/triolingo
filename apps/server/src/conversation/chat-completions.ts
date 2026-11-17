import { readEventData } from "@triolingo/shared/sse";
import * as z from "zod";
import type { ConversationMessage, ConversationModel } from "./model";

export type ChatApi = { apiKey: string; model: string };

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

type Task = "Reply" | "Review";

const completionsUrl = "https://api.openai.com/v1/chat/completions";

const errorSchema = z.object({ error: z.object({ message: z.string() }) });

const choiceSchema = z.object({
  delta: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }).optional(),
  finish_reason: z.string().nullish(),
});

const chunkSchema = z.union([errorSchema, z.object({ choices: z.array(choiceSchema) })]);

async function requestError(model: string, response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = errorSchema.safeParse(body);
  const message = parsed.success ? parsed.data.error.message : response.statusText;
  return new Error(`${model} request failed with status ${response.status}: ${message}`);
}

function checkChoice(model: string, task: Task, choice: z.infer<typeof choiceSchema>): void {
  if (choice.finish_reason === "length") {
    throw new Error(`${task} hit the token limit`);
  }
  if (choice.delta?.refusal || choice.finish_reason === "content_filter") {
    throw new Error(`${model} refused to ${task.toLowerCase()}`);
  }
}

export async function* streamChat(
  api: ChatApi,
  task: Task,
  body: object,
  fetchChat: Fetch,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const response = await fetchChat(completionsUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${api.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: api.model, ...body, stream: true }),
    signal: signal ?? null,
  });
  if (!response.ok) {
    throw await requestError(api.model, response);
  }
  if (response.body === null) {
    throw new Error(`${api.model} sent no body`);
  }
  for await (const data of readEventData(response.body)) {
    if (data === "[DONE]") {
      return;
    }
    const chunk = chunkSchema.parse(JSON.parse(data));
    if ("error" in chunk) {
      throw new Error(chunk.error.message);
    }
    for (const choice of chunk.choices) {
      if (choice.delta?.content) {
        yield choice.delta.content;
      }
      checkChoice(api.model, task, choice);
    }
  }
}

function replyParams(system: string, messages: ConversationMessage[]) {
  return {
    messages: [{ role: "system", content: system }, ...messages],
    reasoning_effort: "low",
    // OpenAI counts the reasoning toward the limit.
    max_completion_tokens: 2000,
  };
}

export function createChatConversation(api: ChatApi, fetchChat: Fetch): ConversationModel {
  return {
    reply: ({ system, messages, signal }) =>
      streamChat(api, "Reply", replyParams(system, messages), fetchChat, signal),
  };
}
