import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CountUp } from "./CountUp";

const afterCounting = { timeout: 2_000 };

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});

afterEach(cleanup);

function renderCountUp(value: number, { reducedMotion = false } = {}) {
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: reducedMotion }));
  const client = new QueryClient();
  return render(<CountUp value={value} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

test("shows the value at once when motion is reduced", () => {
  const { container } = renderCountUp(1284, { reducedMotion: true });

  expect(container.textContent).toBe("1,284");
});

test("starts at zero and counts up to the value", async () => {
  const { container } = renderCountUp(1284);

  expect(container.textContent).toBe("0");
  await vi.waitFor(() => expect(container.textContent).toBe("1,284"), afterCounting);
});

test("counts on from the number on screen when the value changes", async () => {
  const { container, rerender } = renderCountUp(8);
  await vi.waitFor(() => expect(container.textContent).toBe("8"), afterCounting);

  rerender(<CountUp value={12} />);

  expect(container.textContent).toBe("8");
  await vi.waitFor(() => expect(container.textContent).not.toBe("8"));
  expect(Number(container.textContent)).toBeGreaterThan(8);
  await vi.waitFor(() => expect(container.textContent).toBe("12"), afterCounting);
});
