import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useFeedback } from "../report/feedback";
import { FeedbackStatus } from "../report/FeedbackStatus";

export function FeedbackCard({ sessionId }: { sessionId: string }) {
  const feedback = useFeedback(sessionId);
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="w-full max-w-md rounded-lg border border-line bg-surface px-5 py-4 text-left"
    >
      <h2 id={headingId} className="text-sm font-medium text-muted">
        Feedback
      </h2>
      <div aria-live="polite" className="mt-1">
        {feedback.state === "ready" ? (
          <p lang={feedback.report.explanationLanguage}>{feedback.report.summary}</p>
        ) : (
          <FeedbackStatus feedback={feedback} />
        )}
      </div>
      {feedback.state === "ready" && (
        <p className="mt-3">
          <Link
            to="/stats/sessions/$sessionId"
            params={{ sessionId }}
            className="rounded-sm text-muted underline underline-offset-4 transition-colors hover:text-ink"
          >
            Read the full report
          </Link>
        </p>
      )}
    </section>
  );
}
