import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Microphone, openMicrophone } from "../audio/microphone";
import { useMicrophoneTest } from "./microphone-test";

const microphones = vi.hoisted(() => ({ open: vi.fn<typeof openMicrophone>() }));

vi.mock("../audio/microphone", () => ({ openMicrophone: microphones.open }));

const denied = new DOMException("Permission denied", "NotAllowedError");

afterEach(() => {
  cleanup();
  microphones.open.mockReset();
});

function nextOpening() {
  const opening = Promise.withResolvers<Microphone>();
  microphones.open.mockReturnValueOnce(opening.promise);
  return {
    open: async (level: number) => {
      const microphone = { level: vi.fn(() => level), stop: vi.fn(() => Promise.resolve()) };
      await act(async () => opening.resolve(microphone));
      return microphone;
    },
    fail: () => act(async () => opening.reject(denied)),
  };
}

function nextFrame() {
  return new Promise<number>((resolve) => requestAnimationFrame(resolve));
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

test("opens the chosen microphone, follows its level and stops it when turned off", async () => {
  const opening = nextOpening();
  const { result, onOpen, toggle } = renderMicrophoneTest("usb-mic");

  toggle();
  expect(microphones.open).toHaveBeenCalledExactlyOnceWith({
    deviceId: "usb-mic",
    onChunk: expect.any(Function),
    onEnded: expect.any(Function),
  });
  const microphone = await opening.open(0.42);
  expect(onOpen).toHaveBeenCalledOnce();
  expect(result.current).toMatchObject({ state: "on", level: 42 });
  microphone.level.mockReturnValue(0.07);
  await act(nextFrame);
  expect(result.current.level).toBe(7);

  toggle();
  await act(nextFrame);

  expect(microphone.stop).toHaveBeenCalledOnce();
  expect(result.current).toMatchObject({ state: "off", level: 0 });
});

test("stops the old microphone and opens the new one when another is chosen", async () => {
  const first = nextOpening();
  nextOpening();
  const { result, toggle, choose } = renderMicrophoneTest("usb-mic");
  toggle();
  const usbMic = await first.open(0.42);

  choose("headset");

  expect(usbMic.stop).toHaveBeenCalledOnce();
  expect(microphones.open).toHaveBeenLastCalledWith({
    deviceId: "headset",
    onChunk: expect.any(Function),
    onEnded: expect.any(Function),
  });
  expect(result.current).toMatchObject({ state: "on", level: 0 });
});

test("stops the microphone once when unmounted", async () => {
  const opening = nextOpening();
  const { toggle, unmount } = renderMicrophoneTest("usb-mic");
  toggle();
  const microphone = await opening.open(0.42);

  unmount();

  expect(microphone.stop).toHaveBeenCalledOnce();
});

test("stops a microphone that opens after unmounting without reporting it open", async () => {
  const opening = nextOpening();
  const { onOpen, toggle, unmount } = renderMicrophoneTest("usb-mic");
  toggle();
  unmount();

  const microphone = await opening.open(0.42);

  expect(microphone.stop).toHaveBeenCalledOnce();
  expect(onOpen).not.toHaveBeenCalled();
});

test("ignores a failure that comes after the test was turned off", async () => {
  const opening = nextOpening();
  const { result, toggle } = renderMicrophoneTest("usb-mic");
  toggle();
  toggle();

  await opening.fail();

  expect(result.current.state).toBe("off");
});

test("reports a microphone that can't be opened until another one is chosen", async () => {
  const opening = nextOpening();
  const { result, toggle, choose } = renderMicrophoneTest("unplugged");
  toggle();

  await opening.fail();
  expect(result.current).toMatchObject({ state: "failed", level: 0 });
  choose(null);

  expect(result.current.state).toBe("off");
});

test("reports a microphone that stops while it is being tested", async () => {
  const opening = nextOpening();
  const { result, toggle } = renderMicrophoneTest("usb-mic");
  toggle();
  const microphone = await opening.open(0.42);

  act(() => microphones.open.mock.lastCall?.[0].onEnded());

  expect(result.current).toMatchObject({ state: "failed", level: 0 });
  expect(microphone.stop).toHaveBeenCalledOnce();
});

test("tries the microphone again when toggled after a failure", async () => {
  const opening = nextOpening();
  nextOpening();
  const { result, toggle } = renderMicrophoneTest("unplugged");
  toggle();
  await opening.fail();

  toggle();

  expect(result.current.state).toBe("on");
  expect(microphones.open).toHaveBeenCalledTimes(2);
  expect(microphones.open).toHaveBeenLastCalledWith({
    deviceId: "unplugged",
    onChunk: expect.any(Function),
    onEnded: expect.any(Function),
  });
});
