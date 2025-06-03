import type { SessionStart } from "@triolingo/shared/session";
import * as z from "zod";
import { playbackSampleRate } from "../audio/player";
import { openSocket, type PageLocation, parseMessage, type SocketClose, socketUrl } from "./socket";

export const auraMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Metadata") }),
  z.object({ type: z.literal("Flushed") }),
  z.object({ type: z.literal("Cleared") }),
  z.object({ type: z.literal("Warning"), description: z.string() }),
]);

export type AuraMessage = z.infer<typeof auraMessageSchema>;

export type AuraSocket = {
  speak(text: string): void;
  flush(): void;
  clear(): void;
  close(): void;
};

export function auraUrl(tts: SessionStart["tts"], page: PageLocation): string {
  return socketUrl(page, "/api/deepgram/speak", {
    model: tts.voice,
    encoding: "linear16",
    sample_rate: String(playbackSampleRate),
    ...(tts.speed === null ? {} : { speed: String(tts.speed) }),
  });
}

export function parseAuraMessage(text: string): AuraMessage | null {
  return parseMessage(auraMessageSchema, text);
}

export function openAura(
  url: string,
  {
    onMessage,
    onAudio,
    onClose,
  }: {
    onMessage: (message: AuraMessage) => void;
    onAudio: (chunk: Int16Array<ArrayBuffer>) => void;
    onClose: (close: SocketClose) => void;
  },
): AuraSocket {
  const socket = openSocket(url, {
    onText: (text) => {
      const message = parseAuraMessage(text);
      if (message !== null) {
        onMessage(message);
      }
    },
    onBinary: (data) => onAudio(new Int16Array(data)),
    onClose,
  });
  return {
    speak: (text) => socket.send(JSON.stringify({ type: "Speak", text })),
    flush: () => socket.send(JSON.stringify({ type: "Flush" })),
    clear: () => socket.send(JSON.stringify({ type: "Clear" })),
    close: () => socket.close(),
  };
}
