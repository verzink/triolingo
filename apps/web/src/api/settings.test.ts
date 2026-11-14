import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import { afterEach, expect, test, vi } from "vitest";
import { saveSettings } from "./settings";

afterEach(() => {
  vi.restoreAllMocks();
});

function respondWith(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

test("saveSettings PATCHes the changes and returns the settings", async () => {
  const saved: Settings = { ...defaultSettings, subtitles: false, partnerName: "Sam" };
  const fetchSpy = respondWith(Response.json(saved));

  await expect(saveSettings({ subtitles: false, partnerName: "Sam" })).resolves.toEqual(saved);

  expect(fetchSpy).toHaveBeenCalledWith("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: '{"subtitles":false,"partnerName":"Sam"}',
  });
});
