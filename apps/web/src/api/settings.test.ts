import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "./client";
import { saveSettings } from "./settings";

afterEach(() => {
  vi.restoreAllMocks();
});

function respondWith(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

test("saving settings sends only the changed fields and returns all the saved settings", async () => {
  const saved: Settings = { ...defaultSettings, theme: "dark", partnerName: "Sam" };
  const fetchSpy = respondWith(Response.json(saved));

  await expect(saveSettings({ theme: "dark", partnerName: "Sam" })).resolves.toEqual(saved);
  expect(fetchSpy).toHaveBeenCalledWith("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: '{"theme":"dark","partnerName":"Sam"}',
  });
});

test("saving a value the server rejects throws the server's error", async () => {
  respondWith(
    Response.json({ error: "speed: Too big: expected number to be <=1.2" }, { status: 400 }),
  );

  await expect(saveSettings({ speed: 3 })).rejects.toThrow(
    new ApiError(400, "speed: Too big: expected number to be <=1.2"),
  );
});
