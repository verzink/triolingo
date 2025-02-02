import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { routeTree } from "./routeTree.gen";

function pageHeading() {
  return screen.getByRole("heading", { level: 1 });
}

test("marks the current page in the main nav and navigates to another page", async () => {
  vi.stubGlobal("scrollTo", vi.fn());
  const user = userEvent.setup();
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/stats"] }),
  });
  render(<RouterProvider router={router} />);

  await waitFor(() => expect(pageHeading().textContent).toBe("Stats"));
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Stats");

  await user.click(screen.getByRole("link", { name: "Settings" }));

  await waitFor(() => expect(pageHeading().textContent).toBe("Settings"));
});
