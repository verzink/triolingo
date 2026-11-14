import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { useFeedback } from "../report/feedback";
import { FeedbackStatus } from "../report/FeedbackStatus";
import { Report } from "../report/Report";

export const Route = createFileRoute("/stats/sessions/$sessionId")({
  component: ReportPage,
});

function ReportPage() {
  const { sessionId } = Route.useParams();
  const feedback = useFeedback(sessionId);
  const region = useRef<HTMLDivElement>(null);

  return (
    <>
      <title>Feedback · triolingo</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight">
        Feedback
      </h1>
      <div ref={region} tabIndex={-1} aria-live="polite" className="mt-4">
        {feedback.state === "ready" ? (
          <p className="sr-only">Your feedback is ready.</p>
        ) : (
          <FeedbackStatus feedback={feedback} region={region} />
        )}
      </div>
      {feedback.state === "ready" && <Report report={feedback.report} />}
    </>
  );
}
