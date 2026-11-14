import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Microphone, openMicrophone } from "../audio/microphone";
import { useMicrophoneTest } from "./microphone-test";

const microphones = vi.hoisted(() => ({ open: vi.fn<typeof openMicrophone>() }));

vi.mock("../audio/microphone", () => ({ openMicrophone: microphones.open }));

afterEach(() => {
  cleanup();
  microphones.open.mockReset();
});

function nextOpening() {
  const opening = Promise.withResolvers<Microphone>();
  microphones.open.mockReturnValueOnce(opening.promise);
  return {
    open: async (level = 0.42) => {
      const microphone = { level: vi.fn(() => level), stop: vi.fn(() => Promise.resolve()) };
      await act(async () => opening.resolve(microphone));
      return microphone;
    },
    fail: () => act(async () => opening.reject(new DOMException("Denied", "NotAllowedError"))),
  };
}

function nextFrame() {
  return act(() => new Promise(requestAnimationFrame));
}

function openedWith(deviceId: string | null) {
  return { deviceId, onChunk: expect.any(Function), onEnded: expect.any(Function) };
}

function renderMicrophoneTest(microphoneId: string | null) {
  const onOpen = vi.fn();
  const { result, rerender, unmount } = renderHook(
    ({ id }: { id: string | null }) => useMicrophoneTest(id, onOpen),
    { initialProps: { id: microphoneId } },
  );
  return {
    result,
    onOpen,
    toggle: () => act(() => result.current.toggle()),
    choose: (id: string | null) => rerender({ id }),
    unmount,
  };
}

test("follows the chosen microphone's level until turned off", async () => {
  const opening = nextOpening();
  const { result, onOpen, toggle } = renderMicrophoneTest("usb-mic");

  toggle();
  expect(microphones.open).toHaveBeenCalledExactlyOnceWith(openedWith("usb-mic"));
  const microphone = await opening.open();
  expect(onOpen).toHaveBeenCalledOnce();
  expect(result.current).toMatchObject({ state: "on", level: 42 });
  microphone.level.mockReturnValue(0.07);
  await nextFrame();
  expect(result.current.level).toBe(7);

  toggle();
  await nextFrame();

  expect(microphone.stop).toHaveBeenCalledOnce();
  expect(result.current).toMatchObject({ state: "off", level: 0 });
});

test("switches to another microphone when one is chosen", async () => {
  const first = nextOpening();
  nextOpening();
  const { result, toggle, choose } = renderMicrophoneTest("usb-mic");
  toggle();
  const usbMic = await first.open();

  choose("headset");

  expect(usbMic.stop).toHaveBeenCalledOnce();
  expect(microphones.open).toHaveBeenLastCalledWith(openedWith("headset"));
  expect(result.current).toMatchObject({ state: "on", level: 0 });
});

test("stops the microphone once on unmount", async () => {
  const opening = nextOpening();
  const { toggle, unmount } = renderMicrophoneTest("usb-mic");
  toggle();
  const microphone = await opening.open();

  unmount();

  expect(microphone.stop).toHaveBeenCalledOnce();
});

test("stops a microphone that opens after unmount", async () => {
  const opening = nextOpening();
  const { onOpen, toggle, unmount } = renderMicrophoneTest("usb-mic");
  toggle();
  unmount();

  const microphone = await opening.open();

  expect(microphone.stop).toHaveBeenCalledOnce();
  expect(onOpen).not.toHaveBeenCalled();
});

test("ignores a failure after the test was turned off", async () => {
  const opening = nextOpening();
  const { result, toggle } = renderMicrophoneTest("usb-mic");
  toggle();
  toggle();

  await opening.fail();

  expect(result.current.state).toBe("off");
});

test("reports a microphone that won't open until another is chosen", async () => {
  const opening = nextOpening();
  const { result, toggle, choose } = renderMicrophoneTest("unplugged");
  toggle();

  await opening.fail();
  expect(result.current).toMatchObject({ state: "failed", level: 0 });
  choose(null);

  expect(result.current.state).toBe("off");
});

test("reports a microphone that stops mid-test", async () => {
  const opening = nextOpening();
  const { result, toggle } = renderMicrophoneTest("usb-mic");
  toggle();
  const microphone = await opening.open();

  act(() => microphones.open.mock.lastCall?.[0].onEnded());

  expect(result.current).toMatchObject({ state: "failed", level: 0 });
  expect(microphone.stop).toHaveBeenCalledOnce();
});

test("tries again when toggled after a failure", async () => {
  const opening = nextOpening();
  nextOpening();
  const { result, toggle } = renderMicrophoneTest("unplugged");
  toggle();
  await opening.fail();

  toggle();

  expect(result.current.state).toBe("on");
  expect(microphones.open).toHaveBeenCalledTimes(2);
  expect(microphones.open).toHaveBeenLastCalledWith(openedWith("unplugged"));
});
