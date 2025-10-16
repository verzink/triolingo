import { type SessionStart, turnTriggerSchema } from "@triolingo/shared/session";
import { recordingSampleRate } from "@triolingo/shared/wav";
import * as z from "zod";
import { openSocket, parseMessage, type SocketClose } from "./socket";

const fluxMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Connected") }),
  z.object({
    type: z.literal("TurnInfo"),
    event: z.enum(["StartOfTurn", "Update", "EndOfTurn"]),
    transcript: z.string(),
    words: z.array(z.object({ word: z.string(), start: z.number(), end: z.number() })),
    trigger: turnTriggerSchema.optional().catch(undefined),
  }),
  z.object({ type: z.literal("Error"), description: z.string() }),
]);

export type FluxMessage = z.infer<typeof fluxMessageSchema>;

export type FluxSocket = {
  sendAudio(chunk: Int16Array<ArrayBuffer>): void;
  close(): void;
};

export function fluxUrl(flux: SessionStart["flux"]): string {
  const params = new URLSearchParams({
    model: flux.model,
    encoding: "linear16",
    sample_rate: String(recordingSampleRate),
    eot_threshold: String(flux.eotThreshold),
    eot_timeout_ms: String(flux.eotTimeoutMs),
    ...(flux.languageHint === null ? {} : { language_hint: flux.languageHint }),
  });
  return `/api/deepgram/listen?${params.toString()}`;
}

export function parseFluxMessage(text: string): FluxMessage | null {
  return parseMessage(fluxMessageSchema, text);
}

export function openFlux(
  url: string,
  {
    onMessage,
    onClose,
  }: {
    onMessage: (message: FluxMessage) => void;
    onClose: (close: SocketClose) => void;
  },
): FluxSocket {
  const socket = openSocket(url, {
    onText: (text) => {
      const message = parseFluxMessage(text);
      if (message !== null) {
        onMessage(message);
      }
    },
    onBinary: () => {},
    onClose,
  });
  return { sendAudio: (chunk) => socket.send(chunk), close: () => socket.close() };
}
