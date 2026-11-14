import { useQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { settingsQuery } from "../api/queries";
import { LoadStatus } from "../stats/LoadStatus";
import { defaultPeriod, statsSearchSchema } from "../stats/search";
import { StatsView } from "../stats/StatsView";

export const Route = createFileRoute("/stats/")({
  validateSearch: statsSearchSchema,
  search: { middlewares: [stripSearchParams({ period: defaultPeriod })] },
  component: StatsPage,
});

function StatsPage() {
  const search = Route.useSearch();
  const { data: settings, isError } = useQuery(settingsQuery);
  const language = search.language ?? settings?.practiceLanguage;

  return (
    <>
      <title>Stats · triolingo</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight">
        Stats
      </h1>
      {language === undefined ? (
        <LoadStatus failed={isError} />
      ) : (
        <StatsView language={language} period={search.period} metric={search.metric} />
      )}
    </>
  );
}
