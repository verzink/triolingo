import { Link } from "@tanstack/react-router";
import { type Period, splitByPeriod } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { speakingTime } from "../report/format";
import { outlineButton } from "../ui/outline-button";
import { Section } from "../ui/Section";
import { conversationTopic, feedbackNote } from "./history";
import { periodPhrases } from "./period";

type Conversation = Stats["conversations"][number];

const batchSize = 10;

const startTime = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function ConversationHistory({
  conversations,
  period,
  now,
}: {
  conversations: Stats["conversations"];
  period: Period;
  now: number;
}) {
  const [shownCount, setShownCount] = useState(batchSize);
  const list = useRef<HTMLUListElement>(null);
  const newestFirst = splitByPeriod(conversations, period, now).current.toReversed();
  const nextBatch = Math.min(batchSize, newestFirst.length - shownCount);

  const showMore = () => {
    flushSync(() => setShownCount(shownCount + batchSize));
    list.current?.querySelectorAll("a")[shownCount]?.focus();
  };

  return (
    <Section title="Conversations">
      {newestFirst.length === 0 ? (
        <p>No conversations {periodPhrases[period]}.</p>
      ) : (
        <>
          <ul ref={list}>
            {newestFirst.slice(0, shownCount).map((conversation) => (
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
        {startTime.format(startedAt)}
      </Link>
      <p className="text-muted">{conversationTopic(topic)}</p>
      {details.length > 0 && <p className="text-sm text-muted">{details.join(" · ")}</p>}
    </li>
  );
}
