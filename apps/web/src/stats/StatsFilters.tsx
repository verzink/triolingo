import { type LanguageCode, languageCodeSchema, languages } from "@triolingo/shared/languages";
import { type Period, periods } from "@triolingo/shared/progress";
import { useId } from "react";
import { segment, segmented } from "../ui/segmented";
import { SelectBox } from "./SelectBox";
import { useUpdateSearch } from "./search";

const periodLabels: Record<Period, string> = {
  7: "7 days",
  30: "30 days",
  90: "90 days",
  all: "All time",
};

const filterLabel = "text-sm text-muted";

export function StatsFilters({ language, period }: { language: LanguageCode; period: Period }) {
  const periodName = useId();
  const languageId = useId();
  const updateSearch = useUpdateSearch();

  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <fieldset>
        <legend className={filterLabel}>Period</legend>
        <div className={`mt-2 ${segmented}`}>
          {periods.map((option) => (
            <label key={option} className={segment}>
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
        <SelectBox
          id={languageId}
          value={language}
          className="mt-2"
          onChange={(value) => {
            const chosen = languageCodeSchema.safeParse(value);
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
        </SelectBox>
      </div>
    </div>
  );
}
