import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { Report as ReportData } from "@triolingo/shared/report";
import { ArrowRight, CircleCheck, Crosshair } from "lucide-react";
import type { ReactNode } from "react";
import { snippetUrl } from "../api/sessions";
import { useClipPlayer } from "../audio/clip-player";
import { tile } from "../ui/glass-card";
import { Section } from "../ui/Section";
import { speakingTime } from "./format";
import { MetricTable } from "./MetricTable";
import { PronunciationSection } from "./PronunciationSection";
import { Rewrite } from "./Rewrite";
import { SnippetButton } from "./SnippetButton";
import { Tip } from "./Tip";

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

export function Report({ report }: { report: ReportData }) {
  const player = useClipPlayer();
  const details = [
    dateTime.format(report.startedAt),
    languages[report.practiceLanguage].name,
    `${speakingTime(report.speakingMs)} of speaking`,
  ];
  const { practiceLanguage, explanationLanguage } = report;
  const pairedReview = report.strengths.length > 0 && report.keyIssues.length > 0;
  const pairedNumbers = report.metrics.length > 0 && report.nextFocus.length > 0;

  return (
    <>
      <p className="mt-2 text-muted">{details.join(" · ")}</p>
      <p
        lang={explanationLanguage}
        className="mt-8 rounded-3xl border border-accent-bright/25 bg-linear-to-br from-selected/50 to-surface/70 px-6 py-5 text-lg/relaxed shadow-glass sm:px-8 sm:py-6"
      >
        {report.summary}
      </p>
      <div className="grid lg:grid-cols-2 lg:gap-x-6">
        {report.contextFeedback.trim() !== "" && (
          <Cell wide>
            <Section title="How the task went">
              <p lang={explanationLanguage}>{report.contextFeedback}</p>
            </Section>
          </Cell>
        )}
        {report.strengths.length > 0 && (
          <Cell wide={!pairedReview}>
            <Section title="What went well">
              <ul lang={explanationLanguage} className="space-y-5">
                {report.strengths.map(({ title, detail, quote }, index) => (
                  <li key={index} className="flex gap-3">
                    <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-positive" />
                    <div>
                      <p className="font-semibold">{title}</p>
                      <p className="mt-1">{detail}</p>
                      {quote.trim() !== "" && (
                        <p lang={practiceLanguage} className="mt-2 text-muted">
                          “{quote}”
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          </Cell>
        )}
        {report.keyIssues.length > 0 && (
          <Cell wide={!pairedReview}>
            <Section title="What to work on">
              <ul className="space-y-5">
                {report.keyIssues.map(({ title, why, tip }, index) => (
                  <li key={index} className="flex gap-3">
                    <Crosshair aria-hidden className="mt-0.5 size-5 shrink-0 text-accent-ink" />
                    <div>
                      <p lang={explanationLanguage} className="font-semibold">
                        {title}
                      </p>
                      <p lang={explanationLanguage} className="mt-1">
                        {why}
                      </p>
                      <Tip text={tip} lang={explanationLanguage} />
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          </Cell>
        )}
        <Cell wide>
          <Section title="Mistakes">
            {report.mistakes.length === 0 ? (
              <p>No mistakes worth mentioning this time.</p>
            ) : (
              <ul className="space-y-3">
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
        </Cell>
        {report.betterPhrasing.length > 0 && (
          <Cell wide>
            <Section title="Say it more naturally">
              <ul className="space-y-3">
                {report.betterPhrasing.map(({ original, natural, why }, index) => (
                  <li key={index} className={tile}>
                    <Rewrite said={original} better={natural} lang={practiceLanguage} />
                    <p lang={explanationLanguage} className="mt-1.5 text-muted">
                      {why}
                    </p>
                  </li>
                ))}
              </ul>
            </Section>
          </Cell>
        )}
        {report.pronunciation !== null && (
          <Cell wide>
            <PronunciationSection
              sessionId={report.sessionId}
              pronunciation={report.pronunciation}
              player={player}
            />
          </Cell>
        )}
        {report.metrics.length > 0 && (
          <Cell wide={!pairedNumbers}>
            <Section title="Your numbers">
              <MetricTable report={report} />
            </Section>
          </Cell>
        )}
        {report.nextFocus.length > 0 && (
          <Cell wide={!pairedNumbers}>
            <Section title="Next time">
              <ul lang={explanationLanguage} className="space-y-3">
                {report.nextFocus.map((focus, index) => (
                  <li key={index} className="flex gap-3">
                    <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-accent-ink" />
                    {focus}
                  </li>
                ))}
              </ul>
            </Section>
          </Cell>
        )}
      </div>
    </>
  );
}

function Cell({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return <div className={wide ? "grid lg:col-span-2" : "grid"}>{children}</div>;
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
    <li className={tile}>
      <div className="flex items-start gap-3">
        <Rewrite said={mistake.quote} better={mistake.correction} lang={practiceLanguage} />
        {mistake.severity === "low" && (
          <span className="mt-0.5 shrink-0 rounded-full border border-line px-2 text-xs text-muted">
            minor
          </span>
        )}
        {src !== null && (
          <span className="-my-0.5 ml-auto">
            <SnippetButton quote={mistake.quote} playing={playing} onToggle={() => onToggle(src)} />
          </span>
        )}
      </div>
      <p lang={explanationLanguage} className="mt-1.5 text-muted">
        {mistake.explanation}
      </p>
    </li>
  );
}
