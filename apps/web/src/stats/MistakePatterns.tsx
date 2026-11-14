import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { LanguageCode } from "@triolingo/shared/languages";
import { normalizePatternName } from "@triolingo/shared/patterns";
import {
  type Period,
  type PeriodMistake,
  periodMistakes,
  splitByPeriod,
} from "@triolingo/shared/progress";
import type { Settings } from "@triolingo/shared/settings";
import type { Stats } from "@triolingo/shared/stats";
import { settingsQuery } from "../api/queries";
import { Rewrite } from "../report/Rewrite";
import { chip } from "../ui/chip";
import { tile } from "../ui/glass-card";
import { outlineButton } from "../ui/outline-button";
import { Card } from "./Card";
import { conversationTime } from "./history";
import { howOften } from "./how-often";
import { mistakeShares } from "./mistake-shares";
import { periodPhrases } from "./period";
import { useShowMore } from "./show-more";
import { StatusBadge } from "./StatusBadge";

const heading = "Mistake patterns";

const batchSize = 5;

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
  const explanationLanguage = useQuery(settingsQuery).data?.explanationLanguage;
  const periodConversations = splitByPeriod(conversations, period, now).current;
  const noFeedbackYet =
    periodConversations.length > 0 &&
    periodConversations.every(({ analysis }) => analysis !== "done");
  const mistakes = periodMistakes(patterns, period, now);
  const { list, shown, nextBatch, showMore } = useShowMore(mistakes.length, batchSize, "h3");

  if (noFeedbackYet) {
    return (
      <Card title={heading} subline="Mistakes appear once a conversation's feedback is ready." />
    );
  }
  if (mistakes.length === 0) {
    return <Card title={heading} subline={`No mistakes ${periodPhrases[period]}.`} />;
  }
  return (
    <Card
      title={heading}
      subline={`Mistakes ${periodPhrases[period]}, grouped by the rule behind them.`}
    >
      <ul aria-label="Share of mistakes" className="mt-4 flex flex-wrap gap-2">
        {mistakeShares(mistakes).map(({ id, title, share }) => (
          <li key={id ?? "other"} className={chip}>
            <span lang={id === null ? undefined : explanationLanguage}>{title}</span>{" "}
            <span className="text-muted tabular-nums">{share}</span>
          </li>
        ))}
      </ul>
      <ul ref={list} className="mt-5 space-y-3">
        {mistakes.slice(0, shown).map((mistake) => (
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
        <button type="button" className={`mt-5 ${outlineButton}`} onClick={showMore}>
          Show {nextBatch} more
        </button>
      )}
    </Card>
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
  const counts = howOften(inPeriod, overall, period);

  return (
    <li className={tile}>
      <h3 tabIndex={-1} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold">
        <span lang={explanationLanguage}>{title}</span> <StatusBadge status={status} />
      </h3>
      <p className="mt-1 text-sm text-muted">
        {normalizePatternName(rule) === normalizePatternName(title)
          ? counts
          : `${rule} · ${counts}`}
      </p>
      <ul className="mt-3 space-y-2">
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
