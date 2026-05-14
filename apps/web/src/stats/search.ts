import { getRouteApi } from "@tanstack/react-router";
import { languageCodeSchema } from "@triolingo/shared/languages";
import { metricKeys } from "@triolingo/shared/metrics";
import { periods } from "@triolingo/shared/progress";
import * as z from "zod";

export const defaultPeriod = 30;

export const statsSearchSchema = z.object({
  period: z.literal(periods).default(defaultPeriod).catch(defaultPeriod),
  language: languageCodeSchema.optional().catch(undefined),
  metric: z.enum(metricKeys).optional().catch(undefined),
});

type StatsSearch = z.infer<typeof statsSearchSchema>;

const statsRoute = getRouteApi("/stats/");

export function useUpdateSearch() {
  const navigate = statsRoute.useNavigate();
  return (change: Partial<StatsSearch>) => {
    void navigate({
      search: (previous) => ({ ...previous, ...change }),
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  };
}
