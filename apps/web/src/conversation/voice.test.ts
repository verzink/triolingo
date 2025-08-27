import { afterEach, expect, test, vi } from "vitest";
import { createActor, toPromise } from "xstate";
import { createVoice } from "./voice";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("an interrupt the server never answers gives up after two seconds", async () => {
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), milliseconds);
    return controller.signal;
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        signal?.addEventListener("abort", () => reject(signal.reason));
      }),
  );
  const interrupt = createActor(createVoice().actors.interrupt, {
    input: { sessionId: "8d3f1a62-5c7e-4b90-a2d4-6e1f0b9c3a75", spokenText: "Bien sûr, on peut" },
  }).start();
  const settled = expect(toPromise(interrupt)).rejects.toMatchObject({ name: "TimeoutError" });

  await vi.advanceTimersByTimeAsync(1999);
  expect(interrupt.getSnapshot().status).toBe("active");
  await vi.advanceTimersByTimeAsync(1);
  await settled;
});
