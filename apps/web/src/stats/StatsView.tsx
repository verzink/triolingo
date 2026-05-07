import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { Period } from "@triolingo/shared/progress";
import { useState } from "react";
import { statsQuery } from "../api/queries";
import { ConversationHistory } from "./ConversationHistory";
import { KpiTiles } from "./KpiTiles";
import { LoadStatus } from "./LoadStatus";
import { StatsFilters } from "./StatsFilters";

export function StatsView({ language, period }: { language: LanguageCode; period: Period }) {
  const [now] = useState(Date.now);
  const {
    data: stats,
    isError,
    isPlaceholderData,
  } = useQuery({ ...statsQuery(language), placeholderData: keepPreviousData });

  return (
    <>
      <StatsFilters language={language} period={period} />
      <div aria-busy={isPlaceholderData} className="transition-opacity aria-busy:opacity-60">
        {stats === undefined ? (
          <LoadStatus failed={isError} />
        ) : stats.conversations.length === 0 ? (
          <p className="mt-8">
            No {languages[language].name} conversations yet.{" "}
            <Link
              to="/"
              className="rounded-sm text-muted underline underline-offset-4 transition-colors hover:text-ink"
            >
              Start one on Home
            </Link>
            .
          </p>
        ) : (
          <>
            <KpiTiles conversations={stats.conversations} period={period} now={now} />
            <ConversationHistory
              key={`${language} ${period}`}
              conversations={stats.conversations}
              period={period}
              now={now}
            />
          </>
        )}
      </div>
    </>
  );
}
