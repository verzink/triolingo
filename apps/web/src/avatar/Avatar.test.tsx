import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AudioLevels } from "../audio/level";
import type { ConversationStatus } from "../conversation/machine";
import { Avatar } from "./Avatar";

const silent: AudioLevels = { microphone: () => 0, partner: () => 0 };

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});

afterEach(cleanup);

function renderAvatar(status: ConversationStatus, levels = silent) {
  const client = new QueryClient();
  return render(<Avatar status={status} levels={levels} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

test("names the partner's state and renames it when the status changes", () => {
  const { rerender } = renderAvatar("listening");

  expect(screen.queryByRole("img", { name: "Your partner is listening" })).not.toBeNull();

  rerender(<Avatar status="thinking" levels={silent} />);

  expect(screen.queryByRole("img", { name: "Your partner is thinking" })).not.toBeNull();
});

test("draws the body and the mouth as soon as it mounts", () => {
  renderAvatar("idle");

  const outlines = Array.from(screen.getByRole("img").querySelectorAll("path"), (path) =>
    path.getAttribute("d"),
  );

  expect(outlines).toEqual([expect.stringMatching(/^M .+ Z$/), expect.stringMatching(/^M .+ Z$/)]);
});

test("follows the newest levels after a re-render and stops reading them once gone", async () => {
  const firstVoice = vi.fn(() => 0);
  const secondVoice = vi.fn(() => 0);
  const { rerender, unmount } = renderAvatar("speaking", { ...silent, partner: firstVoice });
  await vi.waitFor(() => expect(firstVoice).toHaveBeenCalled());

  rerender(<Avatar status="speaking" levels={{ ...silent, partner: secondVoice }} />);
  const firstReads = firstVoice.mock.calls.length;
  await vi.waitFor(() => expect(secondVoice).toHaveBeenCalled());
  expect(firstVoice).toHaveBeenCalledTimes(firstReads);

  unmount();
  const secondReads = secondVoice.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(secondVoice).toHaveBeenCalledTimes(secondReads);
});
