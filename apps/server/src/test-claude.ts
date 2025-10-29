import Anthropic from "@anthropic-ai/sdk";

export function replayingClient(stream: string) {
  const requests: Request[] = [];
  const client = new Anthropic({
    apiKey: "test",
    fetch: (input, init) => {
      requests.push(
        input instanceof Request ? new Request(input, init) : new Request(String(input), init),
      );
      return Promise.resolve(
        new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
      );
    },
  });
  return { client, requests };
}
