import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { defaultSettings } from "@triolingo/shared/settings";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { settingsQuery } from "./api/queries";
import { useReducedMotion } from "./motion";

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});

afterEach(cleanup);

function renderReducedMotion({ system, setting }: { system: boolean; setting?: boolean }) {
  const systemPreference = Object.assign(new EventTarget(), { matches: system });
  vi.stubGlobal("matchMedia", () => systemPreference);
  const client = new QueryClient();
  if (setting !== undefined) {
    client.setQueryData(settingsQuery.queryKey, { ...defaultSettings, reduceMotion: setting });
  }
  const { result } = renderHook(useReducedMotion, {
    wrapper: ({ children }) => createElement(QueryClientProvider, { client }, children),
  });
  return { result, systemPreference };
}

test.each([
  { system: true, setting: false, reduced: true },
  { system: false, setting: true, reduced: true },
  { system: false, setting: false, reduced: false },
])("system $system, setting $setting: reduced $reduced", ({ system, setting, reduced }) => {
  expect(renderReducedMotion({ system, setting }).result.current).toBe(reduced);
});

test("motion stays on while the settings load", () => {
  expect(renderReducedMotion({ system: false }).result.current).toBe(false);
});

test("follows a change of the system preference", () => {
  const { result, systemPreference } = renderReducedMotion({ system: false, setting: false });

  act(() => {
    systemPreference.matches = true;
    systemPreference.dispatchEvent(new Event("change"));
  });

  expect(result.current).toBe(true);
});
