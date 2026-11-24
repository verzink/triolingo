import { metrics } from "@triolingo/shared/metrics";
import type { Report } from "@triolingo/shared/report";
import type { ReactNode } from "react";
import { snippetUrl } from "../api/sessions";
import type { ClipPlayer } from "../audio/clip-player";
import { ModelDownloadButton, useModelState } from "../pronunciation/ModelDownload";
import { Section } from "../ui/Section";
import { metricValue, timesText } from "./format";
import { SnippetButton } from "./SnippetButton";
import { Tip } from "./Tip";

type Pronunciation = NonNullable<Report["pronunciation"]>;

type DoneCheck = Extract<Pronunciation, { status: "done" }>;

type HeardWord = DoneCheck["unclear"][number] & { stressed?: string | null };

const backgroundLine =
  "The check runs in the background on this computer and shows up here when it's done.";
const unavailableLine = "The pronunciation check needs a browser with WebGPU, such as Chrome.";
const progressBar =
  "mt-3 block h-1.5 w-full max-w-sm appearance-none overflow-hidden rounded-full bg-raised forced-colors:appearance-auto [&::-webkit-progress-bar]:bg-raised [&::-webkit-progress-value]:bg-accent-bright";
const stressTip =
  "Say the vowel in capitals loudest and longest, and let the other vowels shrink to a quick, relaxed uh.";

export function PronunciationSection({
  sessionId,
  pronunciation,
  player,
}: {
  sessionId: string;
  pronunciation: Pronunciation;
  player: ClipPlayer;
}) {
  return (
    <Section title="Pronunciation">
      <div aria-live="polite">
        <StatusLine status={pronunciation.status} />
      </div>
      {pronunciation.status === "done" && (
        <Findings sessionId={sessionId} check={pronunciation} player={player} />
      )}
    </Section>
  );
}

function StatusLine({ status }: { status: Pronunciation["status"] }) {
  if (status === "pending") {
    return <PendingLine />;
  }
  if (status === "unavailable") {
    return <p>{unavailableLine}</p>;
  }
  return <p className="sr-only">Your pronunciation check is ready.</p>;
}

function PendingLine() {
  const model = useModelState();
  if (model.status === "downloading") {
    return (
      <>
        <p>Downloading the pronunciation model. The check starts when it's done.</p>
        <progress
          aria-label="Pronunciation model"
          max={100}
          value={model.percent}
          className={progressBar}
        />
      </>
    );
  }
  if (model.status === "failed") {
    return (
      <>
        <p>The pronunciation model didn't download, so the check can't start.</p>
        <ModelDownloadButton label="Try again" />
      </>
    );
  }
  if (model.status === "missing") {
    return (
      <>
        <p>The check starts once the pronunciation model is installed.</p>
        <ModelDownloadButton label="Download it now" />
      </>
    );
  }
  return <p>{backgroundLine}</p>;
}

function Findings({
  sessionId,
  check: { correctPct, phonesChecked, sounds, unreduced, unclear },
  player,
}: {
  sessionId: string;
  check: DoneCheck;
  player: ClipPlayer;
}) {
  const nothingStoodOut =
    correctPct !== null && sounds.length === 0 && unreduced.length === 0 && unclear.length === 0;

  return (
    <>
      <p className="text-lg font-medium">{leadLine(correctPct, phonesChecked)}</p>
      {nothingStoodOut && <p className="mt-2">Nothing stood out this time.</p>}
      {sounds.length > 0 && (
        <Group title="Sounds that came out differently">
          <ul className="mt-3 space-y-5">
            {sounds.map(({ title, tip, count, examples }, index) => (
              <li key={index}>
                <p>
                  <span className="font-semibold">{title}</span>
                  <span className="text-muted"> · {timesText(count)}</span>
                </p>
                <WordList words={examples} sessionId={sessionId} player={player} />
                {tip !== null && <Tip text={tip} />}
              </li>
            ))}
          </ul>
        </Group>
      )}
      {unreduced.length > 0 && (
        <Group title="Weak syllables said in full">
          <p className="mt-1 text-muted">
            In these words an unstressed syllable kept its full vowel, which often means the stress
            moved. Capitals mark the vowel to stress.
          </p>
          <WordList words={unreduced} sessionId={sessionId} player={player} />
          <Tip text={stressTip} />
        </Group>
      )}
      {unclear.length > 0 && (
        <Group title="Hard to make out">
          <p className="mt-1 text-muted">
            Speech recognition wasn't sure about these words. Your partner may have missed them too.
          </p>
          <WordList words={unclear} sessionId={sessionId} player={player} />
        </Group>
      )}
      <p className="mt-6 border-t border-line pt-5 text-sm text-muted">
        The check is approximate. Trust a mix-up that keeps coming back more than a single word.
      </p>
    </>
  );
}

function leadLine(correctPct: number | null, phonesChecked: number): string {
  if (correctPct === null) {
    return "There wasn't enough clear speech to check your sounds this time.";
  }
  const percent = metricValue(correctPct, metrics.correctSounds);
  return `${percent}% of the ${phonesChecked.toLocaleString("en-GB")} sounds checked came out right.`;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6 border-t border-line pt-6">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function WordList({
  words,
  sessionId,
  player,
}: {
  words: readonly HeardWord[];
  sessionId: string;
  player: ClipPlayer;
}) {
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {words.map(({ word, stressed, snippet }, index) => {
        const src = snippetUrl(sessionId, snippet);
        return (
          <li
            key={index}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-panel/60 py-1 pr-1 pl-3.5"
          >
            {stressed ?? word}
            <SnippetButton
              quote={word}
              playing={src === player.playing}
              onToggle={() => player.toggle(src)}
            />
          </li>
        );
      })}
    </ul>
  );
}
