import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { defaultSettings, type Settings, settingsSchema } from "@triolingo/shared/settings";
import { afterEach, assert, beforeEach, expect, test, vi } from "vitest";
import { healthQuery, settingsQuery } from "../api/queries";
import { testHealth } from "../api/test-health";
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
      assert(respond, `no ${method} request waiting`);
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
  return {
    server,
    client,
    settings: () => result.current.settings,
    failed: () => result.current.failed,
    save: (patch: Partial<Settings>) => act(() => result.current.save(patch)),
  };
}

test("checks on the pronunciation model again once the check is turned on", async () => {
  const { server, client, save } = await renderSaveSettings();
  client.setQueryData(healthQuery.queryKey, testHealth({ pronunciationModel: false }));
  const healthInvalidated = () => client.getQueryState(healthQuery.queryKey)?.isInvalidated;

  save({ level: "C1" });
  await server.answer("PATCH");
  expect(healthInvalidated()).toBe(false);

  save({ pronunciationCheck: true });
  await server.answer("PATCH");
  expect(healthInvalidated()).toBe(true);
});

test("shows a change before the server saves it", async () => {
  const { save, settings } = await renderSaveSettings();

  save({ level: "C1" });
  await flush();

  expect(settings()).toEqual({ ...saved, level: "C1" });
});

test("refetches once after two quick saves and keeps both", async () => {
  const { server, save, settings } = await renderSaveSettings();
  const changed = { ...saved, level: "C1", subtitles: false };

  save({ level: "C1" });
  save({ subtitles: false });
  await server.answer("PATCH");
  expect(settings()).toEqual(changed);
  expect(server.requests()).toEqual(["GET", "PATCH", "PATCH"]);

  await server.answer("PATCH");
  await server.answer("GET");
  expect(settings()).toEqual(changed);
  expect(server.requests()).toEqual(["GET", "PATCH", "PATCH", "GET"]);
});

test("keeps a change made during the refetch", async () => {
  const { server, save, settings } = await renderSaveSettings();

  save({ level: "C1" });
  await server.answer("PATCH");
  save({ subtitles: false });
  await server.answer("GET");

  expect(settings()).toEqual({ ...saved, level: "C1", subtitles: false });
});

test("rolls back a failed save and reports it until the next one", async () => {
  const { server, save, settings, failed } = await renderSaveSettings();

  save({ level: "C1" });
  await server.answer("PATCH", 500);
  expect(settings()).toEqual(saved);
  await server.answer("GET", 500);
  expect(failed()).toBe(true);
  expect(settings()).toEqual(saved);

  save({ subtitles: false });
  await server.answer("PATCH");
  expect(failed()).toBe(false);
  expect(settings()).toEqual({ ...saved, subtitles: false });
});

test("keeps a later change when an earlier save fails", async () => {
  const { server, save, settings } = await renderSaveSettings();

  save({ level: "C1" });
  save({ subtitles: false });
  await server.answer("PATCH", 500);
  expect(settings()?.subtitles).toBe(false);

  await server.answer("PATCH");
  await server.answer("GET");
  expect(settings()).toEqual({ ...saved, subtitles: false });
});
