import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SessionTimer } from "./SessionTimer";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("counts the session down in whole seconds and stops at zero", () => {
  render(<SessionTimer sessionMinutes={10} />);
  expect(screen.queryByText("10:00 left")).not.toBeNull();

  act(() => {
    vi.advanceTimersByTime(61_000);
  });
  expect(screen.queryByText("8:59 left")).not.toBeNull();

  act(() => {
    vi.advanceTimersByTime(10 * 60_000);
  });
  expect(screen.queryByText("0:00 left")).not.toBeNull();
});
