import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { microphoneChoices, systemMicrophone, useMicrophones } from "./microphones";

const studio = { deviceId: "a41f", kind: "audioinput", label: "Studio Mic" } as const;
const headset = { deviceId: "9c07", kind: "audioinput", label: "Headset" } as const;
const hidden = { deviceId: "", kind: "audioinput", label: "" } as const;
const systemDefault = { value: systemMicrophone, label: "System default" };
const studioOption = { value: "a41f", label: "Studio Mic" };
const headsetOption = { value: "9c07", label: "Headset" };
const notConnected = { value: "unplugged", label: "Saved microphone (not connected)" };

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

describe("microphoneChoices", () => {
  test("lists the named microphones after the system default", () => {
    const devices = [
      { deviceId: "default", kind: "audioinput", label: "Default - Studio Mic" },
      { deviceId: "communications", kind: "audioinput", label: "Communications - Headset" },
      studio,
      { deviceId: "e5d2", kind: "audiooutput", label: "Speakers" },
      { deviceId: "77b1", kind: "audioinput", label: "" },
      headset,
    ] as const;

    expect(microphoneChoices(devices, null)).toEqual({
      options: [systemDefault, studioOption, headsetOption],
      listed: true,
    });
  });

  test("offers only the system default while names are hidden", () => {
    expect(microphoneChoices([hidden, { ...hidden, kind: "audiooutput" }], null)).toEqual({
      options: [systemDefault],
      listed: false,
    });
  });

  test.each([
    ["isn't connected", [studio], "unplugged", [studioOption, notConnected]],
    ["hides behind hidden names", [hidden], "a41f", [{ value: "a41f", label: "Saved microphone" }]],
    ["is connected", [studio, headset], "9c07", [studioOption, headsetOption]],
  ])("a saved microphone that %s", (_title, devices, saved, options) => {
    expect(microphoneChoices(devices, saved).options).toEqual([systemDefault, ...options]);
  });
});

async function renderListed() {
  const mediaDevices = Object.assign(new EventTarget(), {
    enumerateDevices: vi.fn(() => Promise.resolve<readonly object[]>([studio])),
  });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: mediaDevices });
  const hook = renderHook(useMicrophones);
  expect(hook.result.current.devices).toEqual([]);
  await waitFor(() => expect(hook.result.current.devices).toEqual([studio]));
  return { mediaDevices, ...hook };
}

describe("useMicrophones", () => {
  test.each<[string, (listed: Awaited<ReturnType<typeof renderListed>>) => void]>([
    [
      "a device change",
      ({ mediaDevices }) => mediaDevices.dispatchEvent(new Event("devicechange")),
    ],
    ["listAgain", ({ result }) => result.current.listAgain()],
  ])("lists the devices again on %s", async (_trigger, trigger) => {
    const listed = await renderListed();
    listed.mediaDevices.enumerateDevices.mockResolvedValue([studio, headset]);

    act(() => trigger(listed));

    await waitFor(() => expect(listed.result.current.devices).toEqual([studio, headset]));
  });

  test("stops listening on unmount", async () => {
    const { mediaDevices, unmount } = await renderListed();

    unmount();
    mediaDevices.dispatchEvent(new Event("devicechange"));

    expect(mediaDevices.enumerateDevices).toHaveBeenCalledOnce();
  });
});
