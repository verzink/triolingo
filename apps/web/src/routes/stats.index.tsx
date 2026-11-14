import { useQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { settingsQuery } from "../api/queries";
import { LoadStatus } from "../stats/LoadStatus";
import { defaultPeriod, statsSearchSchema } from "../stats/search";
import { StatsFilters } from "../stats/StatsFilters";
import { StatsView } from "../stats/StatsView";
import { PageHeading } from "../ui/PageHeading";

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
      <title>Stats · Triolingo</title>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <PageHeading title="Stats" subline="How your speaking is coming along." />
        {language !== undefined && <StatsFilters language={language} period={search.period} />}
      </div>
      {language === undefined ? (
        <LoadStatus failed={isError} />
      ) : (
        <StatsView language={language} period={search.period} metric={search.metric} />
      )}
    </>
  );
}
