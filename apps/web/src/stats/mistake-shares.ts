import type { PeriodMistake } from "@triolingo/shared/progress";

export type MistakeShare = { id: number | null; title: string; share: string };

const namedShares = 5;

const percent = new Intl.NumberFormat("en-US", { style: "percent" });

function sum(mistakes: PeriodMistake[]): number {
  return mistakes.reduce((total, { inPeriod }) => total + inPeriod, 0);
}

function shareText(count: number, total: number): string {
  const share = count / total;
  return share < 0.005 ? "<1%" : percent.format(share);
}

export function mistakeShares(mistakes: PeriodMistake[]): MistakeShare[] {
  const total = sum(mistakes);
  const ranked = mistakes.toSorted((a, b) => b.inPeriod - a.inPeriod);
  // An "Other" share for a single pattern would only hide its name.
  const named = ranked.length > namedShares + 1 ? ranked.slice(0, namedShares) : ranked;
  const shares = named.map(({ id, title, inPeriod }) => ({
    id,
    title,
    share: shareText(inPeriod, total),
  }));
  const rest = ranked.slice(named.length);
  return rest.length === 0
    ? shares
    : [...shares, { id: null, title: "Other", share: shareText(sum(rest), total) }];
}
