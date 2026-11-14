import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FeedbackStatus } from "./FeedbackStatus";

afterEach(cleanup);

test("keeps offering a retry when the server can't be reached", async () => {
  const retry = vi.fn();
  render(<FeedbackStatus feedback={{ state: "retryFailed", retry }} region={{ current: null }} />);

  expect(screen.queryByText("Couldn't reach the server to try again.")).not.toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});
