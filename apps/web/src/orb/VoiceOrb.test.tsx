import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CalmOrb, VoiceOrb } from "./VoiceOrb";

const device = vi.hoisted(() => ({ webgl: true, reducedMotion: false }));

vi.mock("./renderer", () => ({
  get webglSupported() {
    return device.webgl;
  },
  createOrbRenderer: () => ({ draw() {}, restore() {}, dispose() {}, release() {} }),
}));

vi.mock("../motion", () => ({ useReducedMotion: () => device.reducedMotion }));

class IdleObserver {
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  device.webgl = true;
  device.reducedMotion = false;
  vi.stubGlobal("ResizeObserver", IdleObserver);
  vi.stubGlobal("IntersectionObserver", IdleObserver);
});

afterEach(cleanup);

function voices() {
  return { microphone: vi.fn(() => 0.6), partner: vi.fn(() => 0.6) };
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 100));

test("names the orb after the conversation status", () => {
  const levels = voices();
  const { rerender } = render(<VoiceOrb status="idle" levels={levels} />);

  expect(screen.queryByRole("img", { name: "Partner ready to talk" })).not.toBeNull();

  rerender(<VoiceOrb status="thinking" levels={levels} />);

  expect(screen.queryByRole("img", { name: "Thinking of a reply" })).not.toBeNull();
});

test("draws a static outline without WebGL2", () => {
  device.webgl = false;
  render(<VoiceOrb status="idle" levels={voices()} />);

  const orb = screen.getByRole("img");
  expect(orb.querySelector("svg path")).not.toBeNull();
  expect(orb.querySelector("canvas")).toBeNull();
});

test("reads the microphone only while listening or holding", async () => {
  const levels = voices();
  const { rerender } = render(<VoiceOrb status="listening" levels={levels} />);
  await vi.waitFor(() => expect(levels.microphone).toHaveBeenCalled());

  rerender(<VoiceOrb status="holding" levels={levels} />);
  const listened = levels.microphone.mock.calls.length;
  await vi.waitFor(() => expect(levels.microphone.mock.calls.length).toBeGreaterThan(listened));

  rerender(<VoiceOrb status="thinking" levels={levels} />);
  const held = levels.microphone.mock.calls.length;
  await pause();

  expect(levels.microphone).toHaveBeenCalledTimes(held);
  expect(levels.partner).not.toHaveBeenCalled();
});

test("reads the partner's voice while speaking, until unmounted", async () => {
  const levels = voices();
  const { unmount } = render(<VoiceOrb status="speaking" levels={levels} />);
  await vi.waitFor(() => expect(levels.partner).toHaveBeenCalled());
  expect(levels.microphone).not.toHaveBeenCalled();

  unmount();
  const reads = levels.partner.mock.calls.length;
  await pause();

  expect(levels.partner).toHaveBeenCalledTimes(reads);
});

test("ignores the voice when motion is reduced", async () => {
  device.reducedMotion = true;
  const levels = voices();
  render(<VoiceOrb status="speaking" levels={levels} />);

  await pause();

  expect(levels.partner).not.toHaveBeenCalled();
});

test("keeps the calm orb out of the accessibility tree", () => {
  const { container } = render(<CalmOrb />);

  expect(screen.queryByRole("img")).toBeNull();
  expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
});
