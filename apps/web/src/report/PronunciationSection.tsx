import { useQuery } from "@tanstack/react-query";
import { metrics } from "@triolingo/shared/metrics";
import type { Report } from "@triolingo/shared/report";
import type { ReactNode } from "react";
import { healthQuery } from "../api/queries";
import { snippetUrl } from "../api/sessions";
import type { ClipPlayer } from "../audio/clip-player";
import { Section } from "../ui/Section";
import { metricValue, timesText } from "./format";
import { SnippetButton } from "./SnippetButton";

type Pronunciation = NonNullable<Report["pronunciation"]>;

type DoneCheck = Extract<Pronunciation, { status: "done" }>;

type HeardWord = DoneCheck["unclear"][number] & { stressed?: string | null };

const missingModelLine =
  "Your pronunciation will be checked once the pronunciation model is installed: run bun run setup:model in the triolingo folder, then reload this page.";
const backgroundLine =
  "Your pronunciation check runs in the background on this computer and shows up here when it's done.";
const unavailableLine =
  "Your pronunciation couldn't be checked: the check needs a browser with WebGPU, such as Chrome.";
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
  const { data: health } = useQuery(healthQuery);
  return <p>{health?.pronunciationModel === false ? missingModelLine : backgroundLine}</p>;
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
      <p>{leadLine(correctPct, phonesChecked)}</p>
      {nothingStoodOut && <p className="mt-2">Nothing stood out this time.</p>}
      {sounds.length > 0 && (
        <Group title="Sounds that came out differently">
          <ul className="mt-3 space-y-4">
            {sounds.map(({ title, tip, count, examples }, index) => (
              <li key={index}>
                <p>
                  <span className="font-medium">{title}</span>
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
            In these words an unstressed syllable kept its full vowel, so the stress may have landed
            in the wrong place. The capital letters show the vowel to stress.
          </p>
          <WordList words={unreduced} sessionId={sessionId} player={player} />
          <Tip text={stressTip} />
        </Group>
      )}
      {unclear.length > 0 && (
        <Group title="Hard to make out">
          <p className="mt-1 text-muted">
            The speech recognition wasn't sure about these words, so your partner may have missed
            them too.
          </p>
          <WordList words={unclear} sessionId={sessionId} player={player} />
        </Group>
      )}
      <p className="mt-6 text-sm text-muted">
        The check is automatic and approximate: trust a mix-up that keeps coming back more than a
        single word.
      </p>
    </>
  );
}

function leadLine(correctPct: number | null, phonesChecked: number): string {
  if (correctPct === null) {
    return "There wasn't enough clear speech to check your sounds this time.";
  }
  const percent = metricValue(correctPct, metrics.correctSounds);
  return `${percent}% of the ${phonesChecked.toLocaleString("en-GB")} sounds checked sounded right.`;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <h3 className="text-base font-medium">{title}</h3>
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
    <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
      {words.map(({ word, stressed, snippet }, index) => {
        const src = snippetUrl(sessionId, snippet);
        return (
          <li key={index} className="flex gap-1">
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

function Tip({ text }: { text: string }) {
  return (
    <p className="mt-2">
      <span className="font-medium">Tip:</span> {text}
    </p>
  );
}
