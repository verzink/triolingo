import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useHoldSpace } from "./hold-space";

afterEach(cleanup);

function press(type: "keydown" | "keyup", init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent(type, { code: "Space", key: " ", cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

function leaveWindow() {
  window.dispatchEvent(new Event("blur"));
}

test("holds while Space is down and releases when it comes up", () => {
  const send = vi.fn();
  renderHook(() => useHoldSpace(true, send));

  const down = press("keydown");
  const repeat = press("keydown", { repeat: true });
  const up = press("keyup");

  expect(send.mock.calls).toEqual([[{ type: "HOLD" }], [{ type: "RELEASE" }]]);
  expect([down, repeat, up].map((event) => event.defaultPrevented)).toEqual([true, true, true]);
});

test("releases when the window loses focus", () => {
  const send = vi.fn();
  renderHook(() => useHoldSpace(true, send));

  press("keydown");
  leaveWindow();

  expect(send.mock.calls).toEqual([[{ type: "HOLD" }], [{ type: "RELEASE" }]]);
});

test("leaves other keys alone", () => {
  const send = vi.fn();
  renderHook(() => useHoldSpace(true, send));

  const enter = press("keydown", { code: "Enter", key: "Enter" });
  press("keyup", { code: "Enter", key: "Enter" });

  expect(send).not.toHaveBeenCalled();
  expect(enter.defaultPrevented).toBe(false);
});

test("hears nothing once inactive or unmounted", () => {
  const send = vi.fn();
  const { rerender, unmount } = renderHook(({ active }) => useHoldSpace(active, send), {
    initialProps: { active: true },
  });

  rerender({ active: false });
  const down = press("keydown");
  press("keyup");
  leaveWindow();
  rerender({ active: true });
  unmount();
  press("keydown");
  leaveWindow();

  expect(send).not.toHaveBeenCalled();
  expect(down.defaultPrevented).toBe(false);
});
