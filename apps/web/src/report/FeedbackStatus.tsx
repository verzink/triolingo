import { unfinishedStatuses } from "@triolingo/shared/analysis";
import type { RefObject } from "react";
import type { Feedback } from "./feedback";

type UnreadyFeedback = Exclude<Feedback, { state: "ready" }>;

const lines: Record<UnreadyFeedback["state"], string> = {
  loading: "Loading your feedback",
  queued: "Getting your feedback ready",
  transcribing: "Transcribing what you said",
  reviewing: "Reviewing your language",
  failed: "Your feedback didn't come through.",
  retryFailed: "Couldn't reach the server to try again.",
  missing: "There's no feedback for this conversation.",
  unreachable: "Couldn't reach the server to get your feedback.",
};

const unfinished: ReadonlySet<UnreadyFeedback["state"]> = new Set(unfinishedStatuses);

export function FeedbackStatus({
  feedback,
  region,
}: {
  feedback: UnreadyFeedback;
  region: RefObject<HTMLElement | null>;
}) {
  return (
    <>
      <p>{lines[feedback.state]}</p>
      {unfinished.has(feedback.state) && (
        <p className="text-sm text-muted">This usually takes a minute or two.</p>
      )}
      {"retry" in feedback && (
        <button
          type="button"
          className="mt-3 rounded-md border border-line px-3 py-1 text-sm font-medium transition-colors hover:bg-canvas"
          onClick={() => {
            region.current?.focus();
            feedback.retry();
          }}
        >
          Try again
        </button>
      )}
    </>
  );
}
