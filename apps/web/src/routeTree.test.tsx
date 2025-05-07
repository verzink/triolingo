import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { routeTree } from "./routeTree.gen";

test("marks the current page in the main nav and navigates to another page", async () => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const user = userEvent.setup();
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/stats"] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  await screen.findByRole("heading", { level: 1, name: "Stats" });
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Stats");

  await user.click(screen.getByRole("link", { name: "Settings" }));

  await screen.findByRole("heading", { level: 1, name: "Settings" });
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Settings");
});
