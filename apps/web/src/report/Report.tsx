import { languages } from "@triolingo/shared/languages";
import type { Report as ReportData } from "@triolingo/shared/report";
import { speakingTime } from "./format";

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

export function Report({ report }: { report: ReportData }) {
  const details = [
    dateTime.format(report.startedAt),
    languages[report.practiceLanguage].name,
    `${speakingTime(report.speakingMs)} of speaking`,
  ];

  return (
    <>
      <p className="mt-4 text-muted">{details.join(" · ")}</p>
      <p className="mt-6">{report.summary}</p>
    </>
  );
}
