import { Link } from "@tanstack/react-router";
import { type Period, splitByPeriod } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { speakingTime } from "../report/format";
import { outlineButton } from "../ui/outline-button";
import { Section } from "../ui/Section";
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

  return (
    <Section title="Conversations">
      {newestFirst.length === 0 ? (
        <p>No conversations {periodPhrases[period]}.</p>
      ) : (
        <>
          <ul ref={list}>
            {newestFirst.slice(0, shown).map((conversation) => (
              <HistoryItem key={conversation.id} conversation={conversation} />
            ))}
          </ul>
          {nextBatch > 0 && (
            <button type="button" className={`mt-4 ${outlineButton}`} onClick={showMore}>
              Show {nextBatch} more
            </button>
          )}
        </>
      )}
    </Section>
  );
}

function HistoryItem({ conversation }: { conversation: Conversation }) {
  const { id, startedAt, topic, analysis, speakingMs } = conversation;
  const details = [
    speakingMs === null ? null : `${speakingTime(speakingMs)} of speaking`,
    feedbackNote(analysis),
  ].filter((detail) => detail !== null);

  return (
    <li className="border-t border-line py-3">
      <Link
        to="/stats/sessions/$sessionId"
        params={{ sessionId: id }}
        className="rounded-sm font-medium text-muted underline underline-offset-4 transition-colors hover:text-ink"
      >
        {conversationTime(startedAt)}
      </Link>
      <p className="text-muted">{conversationTopic(topic)}</p>
      {details.length > 0 && <p className="text-sm text-muted">{details.join(" · ")}</p>}
    </li>
  );
}
