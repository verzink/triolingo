import { createFileRoute } from "@tanstack/react-router";
import { useFeedback } from "../report/feedback";
import { FeedbackStatus } from "../report/FeedbackStatus";
import { Report } from "../report/Report";

export const Route = createFileRoute("/stats/sessions/$sessionId")({
  component: ReportPage,
});

function ReportPage() {
  const { sessionId } = Route.useParams();
  const feedback = useFeedback(sessionId);

  return (
    <>
      <title>Feedback · triolingo</title>
      <h1 className="text-2xl font-semibold tracking-tight">Feedback</h1>
      <div aria-live="polite" className="mt-4">
        {feedback.state !== "ready" && <FeedbackStatus feedback={feedback} />}
      </div>
      {feedback.state === "ready" && <Report report={feedback.report} />}
    </>
  );
}
