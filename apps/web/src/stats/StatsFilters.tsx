import { type LanguageCode, languageCodeSchema, languages } from "@triolingo/shared/languages";
import { type Period, periods } from "@triolingo/shared/progress";
import { useId } from "react";
import { outlineButton } from "../ui/outline-button";
import { useUpdateSearch } from "./search";

const periodLabels: Record<Period, string> = {
  7: "7 days",
  30: "30 days",
  90: "90 days",
  all: "All time",
};

const filterLabel = "text-sm text-muted";

const pill = `${outlineButton} has-checked:border-accent has-checked:bg-accent has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-accent forced-colors:has-checked:border-[Highlight] forced-colors:has-checked:bg-[Highlight] forced-colors:has-checked:text-[HighlightText] forced-colors:has-checked:forced-color-adjust-none`;

export function StatsFilters({ language, period }: { language: LanguageCode; period: Period }) {
  const periodName = useId();
  const languageId = useId();
  const updateSearch = useUpdateSearch();

  return (
    <div className="mt-6 flex flex-wrap items-end gap-x-8 gap-y-4">
      <fieldset>
        <legend className={filterLabel}>Period</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {periods.map((option) => (
            <label key={option} className={pill}>
              <input
                type="radio"
                name={periodName}
                checked={option === period}
                className="sr-only"
                onChange={() => updateSearch({ period: option })}
              />
              {periodLabels[option]}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={languageId} className={`block ${filterLabel}`}>
          Language
        </label>
        <select
          id={languageId}
          value={language}
          className="mt-1 rounded-md border border-muted bg-surface px-3 py-1 text-sm"
          onChange={(event) => {
            const chosen = languageCodeSchema.safeParse(event.currentTarget.value);
            if (chosen.success) {
              updateSearch({ language: chosen.data });
            }
          }}
        >
          {languageCodeSchema.options.map((code) => (
            <option key={code} value={code}>
              {languages[code].name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
