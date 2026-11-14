import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import type { Period } from "@triolingo/shared/progress";
import { Fragment, useState } from "react";
import { statsQuery } from "../api/queries";
import { glassCard } from "../ui/glass-card";
import { ConversationHistory } from "./ConversationHistory";
import { KpiTiles } from "./KpiTiles";
import { LoadStatus } from "./LoadStatus";
import { MistakePatterns } from "./MistakePatterns";
import { PracticeCalendar } from "./PracticeCalendar";
import { ProgressSection } from "./ProgressSection";
import { SoundsSection } from "./SoundsSection";

export function StatsView({
  language,
  period,
  metric,
}: {
  language: LanguageCode;
  period: Period;
  metric: MetricKey | undefined;
}) {
  const [now] = useState(Date.now);
  const {
    data: stats,
    isError,
    isPlaceholderData,
  } = useQuery({ ...statsQuery(language), placeholderData: keepPreviousData });

  return (
    <div aria-busy={isPlaceholderData} className="transition-opacity aria-busy:opacity-60">
      {stats === undefined ? (
        <LoadStatus failed={isError} />
      ) : stats.conversations.length === 0 ? (
        <p className={`mt-8 px-6 py-5 ${glassCard}`}>
          No {languages[language].name} conversations yet.{" "}
          <Link
            to="/"
            className="rounded-sm font-medium text-accent-ink underline underline-offset-4 transition-colors hover:text-ink"
          >
            Start one on Home
          </Link>
          .
        </p>
      ) : (
        <div className="@container mt-8 space-y-5">
          <KpiTiles conversations={stats.conversations} period={period} now={now} />
          <div className="grid gap-5 @min-[60rem]:grid-cols-[minmax(0,1fr)_auto]">
            <ProgressSection
              conversations={stats.conversations}
              period={period}
              now={now}
              metric={metric}
            />
            <PracticeCalendar conversations={stats.conversations} now={now} />
          </div>
          <Fragment key={`${language} ${period}`}>
            <MistakePatterns
              patterns={stats.patterns}
              conversations={stats.conversations}
              period={period}
              now={now}
              language={language}
            />
            <SoundsSection
              sounds={stats.sounds}
              conversations={stats.conversations}
              period={period}
              now={now}
            />
            <ConversationHistory conversations={stats.conversations} period={period} now={now} />
          </Fragment>
        </div>
      )}
    </div>
  );
}
