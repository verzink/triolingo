import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { PatternStatus } from "@triolingo/shared/patterns";
import {
  type Period,
  type PeriodMistake,
  periodMistakes,
  splitByPeriod,
} from "@triolingo/shared/progress";
import type { Settings } from "@triolingo/shared/settings";
import type { Stats } from "@triolingo/shared/stats";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { settingsQuery } from "../api/queries";
import { Rewrite } from "../report/Rewrite";
import { outlineButton } from "../ui/outline-button";
import { Section } from "../ui/Section";
import { conversationTime } from "./history";
import { mistakeCounts } from "./mistakes";
import { periodPhrases } from "./period";

const batchSize = 5;

const statusLabels: Record<PatternStatus, string> = {
  new: "New",
  recurring: "Recurring",
  improving: "Improving",
  mastered: "Mastered",
};

export function MistakePatterns({
  patterns,
  conversations,
  period,
  now,
  language,
}: {
  patterns: Stats["patterns"];
  conversations: Stats["conversations"];
  period: Period;
  now: number;
  language: LanguageCode;
}) {
  const [shownCount, setShownCount] = useState(batchSize);
  const list = useRef<HTMLUListElement>(null);
  const explanationLanguage = useQuery(settingsQuery).data?.explanationLanguage;
  const periodConversations = splitByPeriod(conversations, period, now).current;
  const noFeedbackYet =
    periodConversations.length > 0 &&
    periodConversations.every(({ analysis }) => analysis !== "done");
  const mistakes = periodMistakes(patterns, period, now);
  const nextBatch = Math.min(batchSize, mistakes.length - shownCount);

  const showMore = () => {
    flushSync(() => setShownCount(shownCount + batchSize));
    list.current?.querySelectorAll("h3")[shownCount]?.focus();
  };

  return (
    <Section title="Mistake patterns">
      {noFeedbackYet ? (
        <p>Mistakes appear once a conversation's feedback is ready.</p>
      ) : mistakes.length === 0 ? (
        <p>No mistakes {periodPhrases[period]}.</p>
      ) : (
        <>
          <p className="text-muted">
            Mistakes {periodPhrases[period]}, grouped by the rule behind them.
          </p>
          <ul ref={list} className="mt-6 space-y-8">
            {mistakes.slice(0, shownCount).map((mistake) => (
              <MistakePattern
                key={mistake.id}
                mistake={mistake}
                period={period}
                language={language}
                explanationLanguage={explanationLanguage}
              />
            ))}
          </ul>
          {nextBatch > 0 && (
            <button type="button" className={`mt-8 ${outlineButton}`} onClick={showMore}>
              Show {nextBatch} more
            </button>
          )}
        </>
      )}
    </Section>
  );
}

function MistakePattern({
  mistake,
  period,
  language,
  explanationLanguage,
}: {
  mistake: PeriodMistake;
  period: Period;
  language: LanguageCode;
  explanationLanguage: Settings["explanationLanguage"] | undefined;
}) {
  const { title, rule, status, inPeriod, overall, examples } = mistake;

  return (
    <li>
      <h3 tabIndex={-1} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-medium">
        <span lang={explanationLanguage}>{title}</span>{" "}
        <span className="rounded border border-line px-1.5 text-xs font-normal text-muted">
          {statusLabels[status]}
        </span>
      </h3>
      <p className="mt-1 text-sm text-muted">
        {rule} · {mistakeCounts(inPeriod, overall, period)}
      </p>
      <ul className="mt-3 space-y-3">
        {examples.map(({ sessionId, startedAt, quote, correction }, index) => (
          <li key={index} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <Rewrite said={quote} better={correction} lang={language} />
            <Link
              to="/stats/sessions/$sessionId"
              params={{ sessionId }}
              className="rounded-sm text-sm text-muted underline underline-offset-4 transition-colors hover:text-ink"
            >
              {conversationTime(startedAt)}
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
