import { expect, test } from "vitest";
import { formatClock } from "./clock";

test("shows whole minutes and two-digit seconds", () => {
  expect(formatClock(600)).toBe("10:00");
  expect(formatClock(581)).toBe("9:41");
  expect(formatClock(65)).toBe("1:05");
  expect(formatClock(59)).toBe("0:59");
  expect(formatClock(0)).toBe("0:00");
});
