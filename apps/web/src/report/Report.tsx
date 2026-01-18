import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { Report as ReportData } from "@triolingo/shared/report";
import { ArrowRight, Play, Square } from "lucide-react";
import { type ReactNode, useId } from "react";
import { snippetUrl } from "../api/sessions";
import { speakingTime } from "./format";
import { MetricTable } from "./MetricTable";
import { useSnippetPlayer } from "./snippet-player";

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

export function Report({ report }: { report: ReportData }) {
  const player = useSnippetPlayer();
  const details = [
    dateTime.format(report.startedAt),
    languages[report.practiceLanguage].name,
    `${speakingTime(report.speakingMs)} of speaking`,
  ];
  const { practiceLanguage, explanationLanguage } = report;

  return (
    <>
      <p className="mt-4 text-muted">{details.join(" · ")}</p>
      <p lang={explanationLanguage} className="mt-6">
        {report.summary}
      </p>
      {report.contextFeedback.trim() !== "" && (
        <Section title="How the task went">
          <p lang={explanationLanguage}>{report.contextFeedback}</p>
        </Section>
      )}
      {report.strengths.length > 0 && (
        <Section title="What went well">
          <ul lang={explanationLanguage} className="space-y-4">
            {report.strengths.map(({ title, detail, quote }, index) => (
              <li key={index}>
                <p className="font-medium">{title}</p>
                <p>{detail}</p>
                {quote.trim() !== "" && (
                  <p lang={practiceLanguage} className="mt-1 text-muted">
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
                <p lang={explanationLanguage} className="font-medium">
                  {title}
                </p>
                <p lang={explanationLanguage}>{why}</p>
                <p className="mt-1">
                  <span className="font-medium">Tip:</span>{" "}
                  <span lang={explanationLanguage}>{tip}</span>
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
            {report.mistakes.map((mistake, index) => {
              const src =
                mistake.snippet === null ? null : snippetUrl(report.sessionId, mistake.snippet);
              return (
                <Mistake
                  key={index}
                  mistake={mistake}
                  practiceLanguage={practiceLanguage}
                  explanationLanguage={explanationLanguage}
                  src={src}
                  playing={src !== null && src === player.playing}
                  onToggle={player.toggle}
                />
              );
            })}
          </ul>
        )}
      </Section>
      {report.betterPhrasing.length > 0 && (
        <Section title="Say it more naturally">
          <ul className="space-y-4">
            {report.betterPhrasing.map(({ original, natural, why }, index) => (
              <li key={index}>
                <Rewrite said={original} better={natural} lang={practiceLanguage} />
                <p lang={explanationLanguage} className="mt-1 text-muted">
                  {why}
                </p>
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
          <ul lang={explanationLanguage} className="list-disc space-y-2 pl-5">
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
  practiceLanguage,
  explanationLanguage,
  src,
  playing,
  onToggle,
}: {
  mistake: ReportData["mistakes"][number];
  practiceLanguage: LanguageCode;
  explanationLanguage: ReportData["explanationLanguage"];
  src: string | null;
  playing: boolean;
  onToggle: (src: string) => void;
}) {
  return (
    <li>
      <div className="flex items-baseline gap-3">
        <Rewrite said={mistake.quote} better={mistake.correction} lang={practiceLanguage} />
        {mistake.severity === "low" && (
          <span className="shrink-0 rounded border border-line px-1.5 text-xs text-muted">
            minor
          </span>
        )}
        {src !== null && (
          <SnippetButton quote={mistake.quote} playing={playing} onToggle={() => onToggle(src)} />
        )}
      </div>
      <p lang={explanationLanguage} className="mt-1 text-muted">
        {mistake.explanation}
      </p>
    </li>
  );
}

function SnippetButton({
  quote,
  playing,
  onToggle,
}: {
  quote: string;
  playing: boolean;
  onToggle: () => void;
}) {
  const Icon = playing ? Square : Play;
  return (
    <button
      type="button"
      aria-label={`${playing ? "Stop" : "Play"} “${quote}”`}
      className="grid size-6 shrink-0 place-items-center self-start rounded-full text-muted transition-colors hover:text-ink"
      onClick={onToggle}
    >
      <Icon aria-hidden className="size-4" />
    </button>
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
