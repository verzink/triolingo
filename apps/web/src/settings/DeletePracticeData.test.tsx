import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { defaultSettings } from "@triolingo/shared/settings";
import { afterEach, expect, test, vi } from "vitest";
import { reportQuery, settingsQuery, statsQuery } from "../api/queries";
import { serve } from "../api/test-fetch";
import { Conversation } from "../conversation/context";
import { sampleReport } from "../report/test-report";
import { sampleStats } from "../stats/test-stats";
import { DeletePracticeData } from "./DeletePracticeData";

const help =
  "Your conversations with their recordings and feedback, your mistake history and what your partner remembers about you.";
const deleteRequest = ["/api/data", { method: "DELETE" }];
const deleted = "Your practice data has been deleted.";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDeletePracticeData(client: QueryClient) {
  render(<DeletePracticeData />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <Conversation.Provider>{children}</Conversation.Provider>
      </QueryClientProvider>
    ),
  });
}

async function openDialog() {
  await userEvent.click(
    screen.getByRole("button", { name: "Delete all practice data", description: help }),
  );
  return within(screen.getByRole("alertdialog", { name: "Delete all practice data?" }));
}

test("deletes the practice data once confirmed and forgets the cached reports and stats but not the settings", async () => {
  const fetchMock = serve({ "/api/data": () => new Response(null, { status: 204 }) });
  const client = new QueryClient();
  client.setQueryData(reportQuery("s1").queryKey, sampleReport);
  client.setQueryData(statsQuery("en").queryKey, sampleStats);
  client.setQueryData(settingsQuery.queryKey, defaultSettings);
  renderDeletePracticeData(client);

  const dialog = await openDialog();
  await userEvent.click(dialog.getByRole("button", { name: "Delete everything" }));

  expect(await screen.findByText(deleted)).toBe(screen.getByRole("status"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(fetchMock.mock.calls).toEqual([deleteRequest]);
  expect(client.getQueryData(reportQuery("s1").queryKey)).toBeUndefined();
  expect(client.getQueryData(statsQuery("en").queryKey)).toBeUndefined();
  expect(client.getQueryData(settingsQuery.queryKey)).toEqual(defaultSettings);
});

test("keeps the dialog open when the deletion fails and starts afresh the next time", async () => {
  let fails = true;
  const fetchMock = serve({
    "/api/data": () =>
      fails
        ? Response.json({ error: "Something went wrong" }, { status: 500 })
        : new Response(null, { status: 204 }),
  });
  renderDeletePracticeData(new QueryClient());

  const dialog = await openDialog();
  await userEvent.click(dialog.getByRole("button", { name: "Delete everything" }));
  expect((await dialog.findByRole("alert")).textContent).toBe(
    "Couldn't delete your practice data. Check that the server is running and try again.",
  );
  await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(fetchMock.mock.calls).toEqual([deleteRequest]);

  const reopened = await openDialog();
  expect(reopened.queryByRole("alert")).toBeNull();
  fails = false;
  await userEvent.click(reopened.getByRole("button", { name: "Delete everything" }));

  expect(await screen.findByText(deleted)).toBe(screen.getByRole("status"));
  expect(fetchMock.mock.calls).toEqual([deleteRequest, deleteRequest]);
});
