type Pending = { line: string; data: string[] };

function parseLines(pending: Pending, text: string): { pending: Pending; events: string[] } {
  const lines = (pending.line + text).split(/\r?\n/);
  const data = [...pending.data];
  const events: string[] = [];
  for (const line of lines.slice(0, -1)) {
    if (line.startsWith("data:")) {
      data.push(line.slice("data:".length).replace(/^ /, ""));
    } else if (line === "" && data.length > 0) {
      events.push(data.splice(0).join("\n"));
    }
  }
  return { pending: { line: lines.at(-1) ?? "", data }, events };
}

export async function* readEventData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let pending: Pending = { line: "", data: [] };
  for await (const chunk of body) {
    const parsed = parseLines(pending, decoder.decode(chunk, { stream: true }));
    pending = parsed.pending;
    yield* parsed.events;
  }
}
