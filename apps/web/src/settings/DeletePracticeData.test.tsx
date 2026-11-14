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

const deleteRequest = ["/api/data", { method: "DELETE" }];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDeletePracticeData(client = new QueryClient()) {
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
    screen.getByRole("button", { name: "Delete all practice data", description: /^Conversations/ }),
  );
  return within(screen.getByRole("alertdialog", { name: "Delete all practice data?" }));
}

function deleteEverything(dialog: ReturnType<typeof within>) {
  return userEvent.click(dialog.getByRole("button", { name: "Delete everything" }));
}

async function expectDeleted() {
  expect(await screen.findByText("Your practice data has been deleted.")).toBe(
    screen.getByRole("status"),
  );
  expect(screen.queryByRole("alertdialog")).toBeNull();
}

test("deleting drops cached reports and stats, not settings", async () => {
  const fetchMock = serve({ "/api/data": () => new Response(null, { status: 204 }) });
  const client = new QueryClient();
  client.setQueryData(reportQuery("s1").queryKey, sampleReport);
  client.setQueryData(statsQuery("en").queryKey, sampleStats);
  client.setQueryData(settingsQuery.queryKey, defaultSettings);
  renderDeletePracticeData(client);

  await deleteEverything(await openDialog());

  await expectDeleted();
  expect(fetchMock.mock.calls).toEqual([deleteRequest]);
  expect(client.getQueryData(reportQuery("s1").queryKey)).toBeUndefined();
  expect(client.getQueryData(statsQuery("en").queryKey)).toBeUndefined();
  expect(client.getQueryData(settingsQuery.queryKey)).toEqual(defaultSettings);
});

test("keeps the dialog open on failure and starts afresh next time", async () => {
  let fails = true;
  const fetchMock = serve({
    "/api/data": () =>
      fails
        ? Response.json({ error: "Something went wrong" }, { status: 500 })
        : new Response(null, { status: 204 }),
  });
  renderDeletePracticeData();

  const dialog = await openDialog();
  await deleteEverything(dialog);
  expect((await dialog.findByRole("alert")).textContent).toBe(
    "Couldn't delete your practice data. Check that the server is running and try again.",
  );
  await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();

  const reopened = await openDialog();
  expect(reopened.queryByRole("alert")).toBeNull();
  fails = false;
  await deleteEverything(reopened);

  await expectDeleted();
  expect(fetchMock.mock.calls).toEqual([deleteRequest, deleteRequest]);
});
