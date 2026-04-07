import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { defaultSettings, type Settings, settingsSchema } from "@triolingo/shared/settings";
import { afterEach, assert, beforeEach, expect, test, vi } from "vitest";
import { settingsQuery } from "../api/queries";
import { useSaveSettings } from "./save-settings";

type Method = "GET" | "PATCH";

const saved: Settings = { ...defaultSettings, name: "Lena" };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function flush() {
  await act(() => vi.advanceTimersByTimeAsync(0));
}

function serveSettings() {
  let stored = saved;
  const waiting: Record<Method, ((status: number) => void)[]> = { GET: [], PATCH: [] };
  const fetchMock = vi.fn((_path: string, init?: RequestInit) => {
    const method = init?.method === "PATCH" ? "PATCH" : "GET";
    return new Promise<Response>((resolve) => {
      waiting[method].push((status) => {
        if (status !== 200) {
          resolve(Response.json({ error: "Something went wrong" }, { status }));
          return;
        }
        if (typeof init?.body === "string") {
          stored = settingsSchema.parse({ ...stored, ...JSON.parse(init.body) });
        }
        resolve(Response.json(stored));
      });
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    requests: () => fetchMock.mock.calls.map(([, init]) => init?.method ?? "GET"),
    answer: async (method: Method, status = 200) => {
      await flush();
      const respond = waiting[method].shift();
      assert(respond, `No ${method} request is waiting for an answer`);
      respond(status);
      await flush();
    },
  };
}

async function renderSaveSettings() {
  const server = serveSettings();
  const client = new QueryClient();
  const { result } = renderHook(
    () => ({ settings: useQuery(settingsQuery).data, ...useSaveSettings() }),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await server.answer("GET");
  return { result, server };
}

test("shows a change in the settings before the server has saved it", async () => {
  const { result } = await renderSaveSettings();

  act(() => result.current.save({ theme: "dark" }));
  await flush();

  expect(result.current.settings).toEqual({ ...saved, theme: "dark" });
});

test("keeps the second of two changes in a row and fetches the settings again once both are saved", async () => {
  const { result, server } = await renderSaveSettings();
  const changed = { ...saved, theme: "dark", subtitles: false };

  act(() => result.current.save({ theme: "dark" }));
  act(() => result.current.save({ subtitles: false }));
  await flush();
  expect(result.current.settings).toEqual(changed);

  await server.answer("PATCH");
  expect(result.current.settings).toEqual(changed);
  expect(server.requests()).toEqual(["GET", "PATCH", "PATCH"]);

  await server.answer("PATCH");
  await server.answer("GET");
  expect(result.current.settings).toEqual(changed);
  expect(server.requests()).toEqual(["GET", "PATCH", "PATCH", "GET"]);
});

test("keeps a change made while the settings are being fetched again", async () => {
  const { result, server } = await renderSaveSettings();

  act(() => result.current.save({ theme: "dark" }));
  await server.answer("PATCH");
  act(() => result.current.save({ subtitles: false }));
  await server.answer("GET");

  expect(result.current.settings).toEqual({ ...saved, theme: "dark", subtitles: false });
});

test("goes back to the saved settings when a save fails and reports it until the next save", async () => {
  const { result, server } = await renderSaveSettings();

  act(() => result.current.save({ theme: "dark" }));
  await server.answer("PATCH", 500);
  await server.answer("GET");
  expect(result.current.failed).toBe(true);
  expect(result.current.settings).toEqual(saved);

  act(() => result.current.save({ subtitles: false }));
  await server.answer("PATCH");
  expect(result.current.failed).toBe(false);
  expect(result.current.settings).toEqual({ ...saved, subtitles: false });
});

test("goes back to the saved settings as soon as a save fails, even when they can't be fetched again", async () => {
  const { result, server } = await renderSaveSettings();

  act(() => result.current.save({ theme: "dark" }));
  await server.answer("PATCH", 500);
  expect(result.current.settings).toEqual(saved);

  await server.answer("GET", 500);
  expect(result.current.settings).toEqual(saved);
});

test("keeps a later change on screen when an earlier one fails to save", async () => {
  const { result, server } = await renderSaveSettings();

  act(() => result.current.save({ theme: "dark" }));
  act(() => result.current.save({ subtitles: false }));
  await server.answer("PATCH", 500);
  expect(result.current.settings?.subtitles).toBe(false);

  await server.answer("PATCH");
  await server.answer("GET");
  expect(result.current.settings).toEqual({ ...saved, subtitles: false });
});
