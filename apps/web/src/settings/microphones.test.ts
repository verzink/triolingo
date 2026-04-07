import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { microphoneChoices, systemMicrophone, useMicrophones } from "./microphones";

const studio = { deviceId: "a41f", kind: "audioinput", label: "Studio Mic" } as const;
const headset = { deviceId: "9c07", kind: "audioinput", label: "Headset" } as const;
const systemDefault = { value: systemMicrophone, label: "System default" };

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

function fakeMediaDevices(devices: readonly object[]) {
  const mediaDevices = Object.assign(new EventTarget(), {
    enumerateDevices: vi.fn(() => Promise.resolve(devices)),
  });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: mediaDevices });
  return mediaDevices;
}

test("offers the system default first, then the named microphones in the browser's order", () => {
  const devices = [
    { deviceId: "default", kind: "audioinput", label: "Default - Studio Mic" },
    { deviceId: "communications", kind: "audioinput", label: "Communications - Headset" },
    studio,
    { deviceId: "e5d2", kind: "audiooutput", label: "Speakers" },
    { deviceId: "77b1", kind: "audioinput", label: "" },
    headset,
  ] as const;

  expect(microphoneChoices(devices, null)).toEqual({
    options: [
      systemDefault,
      { value: "a41f", label: "Studio Mic" },
      { value: "9c07", label: "Headset" },
    ],
    listed: true,
  });
});

test("offers only the system default while the browser hides the microphones", () => {
  const hidden = [
    { deviceId: "", kind: "audioinput", label: "" },
    { deviceId: "", kind: "audiooutput", label: "" },
  ] as const;

  expect(microphoneChoices(hidden, null)).toEqual({ options: [systemDefault], listed: false });
});

test("keeps a saved microphone that isn't connected as the last choice", () => {
  expect(microphoneChoices([studio], "unplugged").options).toEqual([
    systemDefault,
    { value: "a41f", label: "Studio Mic" },
    { value: "unplugged", label: "Saved microphone (not connected)" },
  ]);
});

test("doesn't call a saved microphone disconnected while the browser hides the names", () => {
  const hidden = [{ deviceId: "", kind: "audioinput", label: "" }] as const;

  expect(microphoneChoices(hidden, "a41f").options).toEqual([
    systemDefault,
    { value: "a41f", label: "Saved microphone" },
  ]);
});

test("adds nothing for a saved microphone that is connected", () => {
  expect(microphoneChoices([studio, headset], "9c07").options).toEqual([
    systemDefault,
    { value: "a41f", label: "Studio Mic" },
    { value: "9c07", label: "Headset" },
  ]);
});

test("lists the devices once mounted", async () => {
  fakeMediaDevices([studio]);

  const { result } = renderHook(useMicrophones);

  expect(result.current.devices).toEqual([]);
  await waitFor(() => expect(result.current.devices).toEqual([studio]));
});

test("lists the devices again when one is plugged in or out", async () => {
  const mediaDevices = fakeMediaDevices([studio]);
  const { result } = renderHook(useMicrophones);
  await waitFor(() => expect(result.current.devices).toEqual([studio]));

  mediaDevices.enumerateDevices.mockResolvedValue([studio, headset]);
  mediaDevices.dispatchEvent(new Event("devicechange"));

  await waitFor(() => expect(result.current.devices).toEqual([studio, headset]));
});

test("lists the devices again when asked", async () => {
  const nameless = { deviceId: "", kind: "audioinput", label: "" };
  const mediaDevices = fakeMediaDevices([nameless]);
  const { result } = renderHook(useMicrophones);
  await waitFor(() => expect(result.current.devices).toEqual([nameless]));

  mediaDevices.enumerateDevices.mockResolvedValue([studio, headset]);
  act(() => result.current.listAgain());

  await waitFor(() => expect(result.current.devices).toEqual([studio, headset]));
});

test("stops listening once unmounted", async () => {
  const mediaDevices = fakeMediaDevices([studio]);
  const { result, unmount } = renderHook(useMicrophones);
  await waitFor(() => expect(result.current.devices).toEqual([studio]));

  unmount();
  mediaDevices.dispatchEvent(new Event("devicechange"));

  expect(mediaDevices.enumerateDevices).toHaveBeenCalledOnce();
});
