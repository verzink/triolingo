import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AverageLine } from "./AverageLine";

const afterDrawing = { timeout: 2_000 };

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});

afterEach(cleanup);

function renderLine(d: string, { reducedMotion = false } = {}) {
  const systemPreference = Object.assign(new EventTarget(), { matches: reducedMotion });
  vi.stubGlobal("matchMedia", () => systemPreference);
  const client = new QueryClient();
  const { container, rerender } = render(
    <svg>
      <AverageLine d={d} />
    </svg>,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return {
    systemPreference,
    dashOffset: () => container.querySelector("path")?.getAttribute("stroke-dashoffset"),
    redraw: (next: string) =>
      rerender(
        <svg>
          <AverageLine d={next} />
        </svg>,
      ),
  };
}

test("shows the whole line at once when motion is reduced", () => {
  const { dashOffset } = renderLine("M0,10L50,0", { reducedMotion: true });

  expect(dashOffset()).toBeNull();
});

test("draws the line in", async () => {
  const { dashOffset } = renderLine("M0,10L50,0");

  expect(dashOffset()).toBe("1");
  await vi.waitFor(() => expect(dashOffset()).toBe("0"), afterDrawing);
});

test("keeps the drawn line when its shape changes", async () => {
  const { dashOffset, redraw } = renderLine("M0,10L50,0");
  await vi.waitFor(() => expect(dashOffset()).toBe("0"), afterDrawing);

  redraw("M0,10L50,5");

  expect(dashOffset()).toBe("0");
});

test("shows the whole line at once when motion is reduced mid-draw", () => {
  const { dashOffset, systemPreference } = renderLine("M0,10L50,0");

  act(() => {
    systemPreference.matches = true;
    systemPreference.dispatchEvent(new Event("change"));
  });

  expect(dashOffset()).toBeNull();
});
