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

function currentLink() {
  return screen.getByRole("link", { current: "page" }).textContent;
}

test("nav, title and focus follow the page", async () => {
  const user = userEvent.setup();
  renderAppAt("/stats");

  await screen.findByRole("heading", { level: 1, name: "Stats" });
  expect(currentLink()).toBe("Stats");
  expect(document.title).toBe("Stats · Triolingo");
  expect(document.activeElement).toBe(document.body);

  await user.click(screen.getByRole("link", { name: "Settings" }));

  const heading = await screen.findByRole("heading", { level: 1, name: "Settings" });
  expect(currentLink()).toBe("Settings");
  expect(document.title).toBe("Settings · Triolingo");
  await vi.waitFor(() => expect(document.activeElement).toBe(heading));
});

test("the profile link opens About you and never marks itself current", async () => {
  const user = userEvent.setup();
  renderAppAt("/stats");
  const profile = await screen.findByRole("link", { name: "About you" });
  expect(profile.getAttribute("href")).toBe("/settings#about-you");

  await user.click(profile);

  await screen.findByRole("heading", { level: 1, name: "Settings" });
  expect(currentLink()).toBe("Settings");
});

test("404 page leads back to Home", async () => {
  const user = userEvent.setup();
  renderAppAt("/missing");

  await screen.findByRole("heading", { level: 1, name: "Page not found" });
  expect(document.title).toBe("Page not found · Triolingo");

  await user.click(screen.getByRole("link", { name: "Back to Home" }));

  await screen.findByRole("heading", { level: 1, name: "Home" });
  expect(document.title).toBe("Triolingo");
});
