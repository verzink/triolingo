import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { Report as ReportData } from "@triolingo/shared/report";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { speakingTime } from "./format";
import { MetricTable } from "./MetricTable";

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

export function Report({ report }: { report: ReportData }) {
  const details = [
    dateTime.format(report.startedAt),
    languages[report.practiceLanguage].name,
    `${speakingTime(report.speakingMs)} of speaking`,
  ];
  const lang = report.practiceLanguage;

  return (
    <>
      <p className="mt-4 text-muted">{details.join(" · ")}</p>
      <p className="mt-6">{report.summary}</p>
      {report.contextFeedback.trim() !== "" && (
        <Section title="How the task went">
          <p>{report.contextFeedback}</p>
        </Section>
      )}
      {report.strengths.length > 0 && (
        <Section title="What went well">
          <ul className="space-y-4">
            {report.strengths.map(({ title, detail, quote }, index) => (
              <li key={index}>
                <p className="font-medium">{title}</p>
                <p>{detail}</p>
                {quote.trim() !== "" && (
                  <p lang={lang} className="mt-1 text-muted">
                    “{quote}”
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {report.keyIssues.length > 0 && (
        <Section title="What to work on">
          <ul className="space-y-4">
            {report.keyIssues.map(({ title, why, tip }, index) => (
              <li key={index}>
                <p className="font-medium">{title}</p>
                <p>{why}</p>
                <p className="mt-1">
                  <span className="font-medium">Tip:</span> {tip}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Mistakes">
        {report.mistakes.length === 0 ? (
          <p>No mistakes worth mentioning this time.</p>
        ) : (
          <ul className="space-y-4">
            {report.mistakes.map((mistake, index) => (
              <Mistake key={index} mistake={mistake} lang={lang} />
            ))}
          </ul>
        )}
      </Section>
      {report.betterPhrasing.length > 0 && (
        <Section title="Say it more naturally">
          <ul className="space-y-4">
            {report.betterPhrasing.map(({ original, natural, why }, index) => (
              <li key={index}>
                <Rewrite said={original} better={natural} lang={lang} />
                <p className="mt-1 text-muted">{why}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {report.metrics.length > 0 && (
        <Section title="Your numbers">
          <MetricTable report={report} />
        </Section>
      )}
      {report.nextFocus.length > 0 && (
        <Section title="Next time">
          <ul className="list-disc space-y-2 pl-5">
            {report.nextFocus.map((focus, index) => (
              <li key={index}>{focus}</li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="mt-10">
      <h2 id={headingId} className="mb-3 text-lg font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Mistake({
  mistake,
  lang,
}: {
  mistake: ReportData["mistakes"][number];
  lang: LanguageCode;
}) {
  return (
    <li>
      <div className="flex items-baseline gap-3">
        <Rewrite said={mistake.quote} better={mistake.correction} lang={lang} />
        {mistake.severity === "low" && (
          <span className="shrink-0 rounded border border-line px-1.5 text-xs text-muted">
            minor
          </span>
        )}
      </div>
      <p className="mt-1 text-muted">{mistake.explanation}</p>
    </li>
  );
}

function Rewrite({ said, better, lang }: { said: string; better: string; lang: LanguageCode }) {
  return (
    <p className="flex flex-wrap gap-x-2">
      <span className="sr-only">You said:</span>
      <span lang={lang} className="text-muted">
        “{said}”
      </span>
      <span className="flex gap-2">
        <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-muted" />
        <span className="sr-only">Better:</span>
        <span lang={lang} className="font-medium">
          {better}
        </span>
      </span>
    </p>
  );
}
