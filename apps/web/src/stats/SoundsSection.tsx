import { Link } from "@tanstack/react-router";
import {
  type Period,
  type PeriodSound,
  periodSounds,
  splitByPeriod,
} from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { Tip } from "../report/Tip";
import { outlineButton } from "../ui/outline-button";
import { Section } from "../ui/Section";
import { conversationTime } from "./history";
import { howOften } from "./how-often";
import { periodPhrases } from "./period";
import { useShowMore } from "./show-more";
import { StatusBadge } from "./StatusBadge";

type Conversation = Stats["conversations"][number];

const batchSize = 5;

function pronunciationChecked({ metrics }: Conversation): boolean {
  return typeof metrics?.correctSounds === "number";
}

export function SoundsSection({
  sounds,
  conversations,
  period,
  now,
}: {
  sounds: Stats["sounds"];
  conversations: Stats["conversations"];
  period: Period;
  now: number;
}) {
  const soundsInPeriod = periodSounds(sounds, period, now);
  const periodConversations = splitByPeriod(conversations, period, now).current;
  const { list, shown, nextBatch, showMore } = useShowMore(soundsInPeriod.length, batchSize, "h3");

  if (sounds.length === 0 && !conversations.some(pronunciationChecked)) {
    return null;
  }

  return (
    <Section title="Sounds">
      {soundsInPeriod.length === 0 ? (
        <p>
          {periodConversations.some(pronunciationChecked)
            ? `No sounds came out differently ${periodPhrases[period]}.`
            : `No pronunciation checks ${periodPhrases[period]}.`}
        </p>
      ) : (
        <>
          <p className="text-muted">Sounds that came out differently {periodPhrases[period]}.</p>
          <ul ref={list} className="mt-6 space-y-8">
            {soundsInPeriod.slice(0, shown).map((sound) => (
              <SoundItem key={sound.key} sound={sound} period={period} />
            ))}
          </ul>
          {nextBatch > 0 && (
            <button type="button" className={`mt-8 ${outlineButton}`} onClick={showMore}>
              Show {nextBatch} more
            </button>
          )}
        </>
      )}
    </Section>
  );
}

function SoundItem({ sound, period }: { sound: PeriodSound; period: Period }) {
  const { title, tip, status, inPeriod, overall, examples } = sound;

  return (
    <li>
      <h3 tabIndex={-1} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-medium">
        {title} <StatusBadge status={status} />
      </h3>
      <p className="mt-1 text-sm text-muted">{howOften(inPeriod, overall, period)}</p>
      <ul className="mt-3 space-y-3">
        {examples.map(({ sessionId, startedAt, words }) => (
          <li key={sessionId} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            {words.join(", ")}
            <Link
              to="/stats/sessions/$sessionId"
              params={{ sessionId }}
              className="rounded-sm text-sm text-muted underline underline-offset-4 transition-colors hover:text-ink"
            >
              {conversationTime(startedAt)}
            </Link>
          </li>
        ))}
      </ul>
      {tip !== null && <Tip text={tip} />}
    </li>
  );
}
