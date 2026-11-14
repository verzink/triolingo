import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { useFeedback } from "../report/feedback";
import { FeedbackStatus } from "../report/FeedbackStatus";
import { Report } from "../report/Report";
import { glassCard } from "../ui/glass-card";
import { PageHeading } from "../ui/PageHeading";

export const Route = createFileRoute("/stats/sessions/$sessionId")({
  component: ReportPage,
});

function ReportPage() {
  const { sessionId } = Route.useParams();
  const feedback = useFeedback(sessionId);
  const region = useRef<HTMLDivElement>(null);
  const ready = feedback.state === "ready";

  return (
    <>
      <title>Feedback · Triolingo</title>
      <PageHeading title="Feedback" />
      <div
        ref={region}
        tabIndex={-1}
        aria-live="polite"
        className={ready ? undefined : `mt-8 max-w-xl px-6 py-5 ${glassCard}`}
      >
        {ready ? (
          <p className="sr-only">Your feedback is ready.</p>
        ) : (
          <FeedbackStatus feedback={feedback} region={region} />
        )}
      </div>
      {feedback.state === "ready" && <Report report={feedback.report} />}
    </>
  );
}
