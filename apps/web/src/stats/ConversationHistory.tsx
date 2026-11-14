import { Link } from "@tanstack/react-router";
import { type Period, splitByPeriod } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { speakingTime } from "../report/format";
import { outlineButton } from "../ui/outline-button";
import { Card } from "./Card";
import { conversationTime, conversationTopic, feedbackNote } from "./history";
import { periodPhrases } from "./period";
import { useShowMore } from "./show-more";

type Conversation = Stats["conversations"][number];

const batchSize = 10;

export function ConversationHistory({
  conversations,
  period,
  now,
}: {
  conversations: Stats["conversations"];
  period: Period;
  now: number;
}) {
  const newestFirst = splitByPeriod(conversations, period, now).current.toReversed();
  const { list, shown, nextBatch, showMore } = useShowMore(newestFirst.length, batchSize, "a");

  if (newestFirst.length === 0) {
    return <Card title="Conversations" subline={`No conversations ${periodPhrases[period]}.`} />;
  }
  return (
    <Card title="Conversations">
      <ul ref={list} className="mt-3">
        {newestFirst.slice(0, shown).map((conversation) => (
          <HistoryItem key={conversation.id} conversation={conversation} />
        ))}
      </ul>
      {nextBatch > 0 && (
        <button type="button" className={`mt-4 ${outlineButton}`} onClick={showMore}>
          Show {nextBatch} more
        </button>
      )}
    </Card>
  );
}

function HistoryItem({ conversation }: { conversation: Conversation }) {
  const { id, startedAt, topic, analysis, speakingMs } = conversation;
  const details = [
    speakingMs === null ? null : `${speakingTime(speakingMs)} of speaking`,
    feedbackNote(analysis),
  ].filter((detail) => detail !== null);

  return (
    <li className="grid gap-x-6 gap-y-0.5 border-t border-line py-3.5 sm:grid-cols-[10.5rem_minmax(0,1fr)_auto] sm:items-baseline">
      <Link
        to="/stats/sessions/$sessionId"
        params={{ sessionId: id }}
        className="justify-self-start rounded-sm text-sm font-medium text-muted underline underline-offset-4 transition-colors hover:text-ink"
      >
        {conversationTime(startedAt)}
      </Link>
      <p className="font-medium">{conversationTopic(topic)}</p>
      {details.length > 0 && <p className="text-sm text-muted">{details.join(" · ")}</p>}
    </li>
  );
}
