import { Link } from "@tanstack/react-router";
import { ArrowRight, MessageSquareText } from "lucide-react";
import { useId, useRef } from "react";
import { useFeedback } from "../report/feedback";
import { FeedbackStatus } from "../report/FeedbackStatus";
import { glassCard } from "../ui/glass-card";
import { outlineButton } from "../ui/outline-button";

export function FeedbackCard({ sessionId }: { sessionId: string }) {
  const feedback = useFeedback(sessionId);
  const headingId = useId();
  const region = useRef<HTMLDivElement>(null);

  return (
    <section aria-labelledby={headingId} className={`w-full max-w-xl p-6 text-left ${glassCard}`}>
      <h2 id={headingId} className="flex items-center gap-2 text-sm font-semibold text-accent-ink">
        <MessageSquareText aria-hidden className="size-4" />
        Feedback
      </h2>
      <div ref={region} tabIndex={-1} aria-live="polite" className="mt-3 leading-relaxed">
        {feedback.state === "ready" ? (
          <p lang={feedback.report.explanationLanguage}>{feedback.report.summary}</p>
        ) : (
          <FeedbackStatus feedback={feedback} region={region} />
        )}
      </div>
      {feedback.state === "ready" && (
        <Link
          to="/stats/sessions/$sessionId"
          params={{ sessionId }}
          className={`mt-5 inline-flex items-center gap-2 ${outlineButton}`}
        >
          Read the full report
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      )}
    </section>
  );
}
