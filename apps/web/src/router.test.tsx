import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Conversation } from "./conversation/context";
import { grantLocks } from "./pronunciation/test-locks";
import { createAppRouter } from "./router";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  grantLocks();
});

afterEach(cleanup);

function renderAppAt(path: string) {
  const router = createAppRouter({ history: createMemoryHistory({ initialEntries: [path] }) });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Conversation.Provider>
        <RouterProvider router={router} />
      </Conversation.Provider>
    </QueryClientProvider>,
  );
}

test("keeps the main nav and the document title in sync with the current page", async () => {
  const user = userEvent.setup();
  renderAppAt("/stats");

  await screen.findByRole("heading", { level: 1, name: "Stats" });
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Stats");
  expect(document.title).toBe("Stats · triolingo");

  await user.click(screen.getByRole("link", { name: "Settings" }));

  await screen.findByRole("heading", { level: 1, name: "Settings" });
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Settings");
  expect(document.title).toBe("Settings · triolingo");
});

test("moves the focus to the new page's heading after a link, but not on the first load", async () => {
  const user = userEvent.setup();
  renderAppAt("/stats");

  await screen.findByRole("heading", { level: 1, name: "Stats" });
  expect(document.activeElement).toBe(document.body);

  await user.click(screen.getByRole("link", { name: "Settings" }));

  const heading = await screen.findByRole("heading", { level: 1, name: "Settings" });
  await vi.waitFor(() => expect(document.activeElement).toBe(heading));
});

test("shows the not-found page with its own title and leads back to Home", async () => {
  const user = userEvent.setup();
  renderAppAt("/missing");

  await screen.findByRole("heading", { level: 1, name: "Page not found" });
  expect(document.title).toBe("Page not found · triolingo");

  await user.click(screen.getByRole("link", { name: "Back to Home" }));

  await screen.findByRole("heading", { level: 1, name: "Home" });
  expect(document.title).toBe("triolingo");
});
