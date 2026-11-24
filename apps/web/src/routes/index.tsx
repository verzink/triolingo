import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { defaultSettings } from "@triolingo/shared/settings";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { settingsQuery } from "../api/queries";
import { Conversation, voiceLevels } from "../conversation/context";
import { type ConversationStatus, conversationStatus, type Notice } from "../conversation/machine";
import { FeedbackCard } from "../home/FeedbackCard";
import { HeroFeatures, HeroText } from "../home/Hero";
import { useHoldSpace } from "../home/hold-space";
import { MainButton } from "../home/MainButton";
import { QuickSetup } from "../home/QuickSetup";
import { SessionTimer } from "../home/SessionTimer";
import { Subtitles, SubtitlesToggle } from "../home/Subtitles";
import { VoiceOrb } from "../orb/VoiceOrb";

export const Route = createFileRoute("/")({
  component: HomePage,
});

const statusLines: Record<Exclude<ConversationStatus, "ended">, string> = {
  idle: "Ready when you are",
  starting: "Getting ready",
  listening: "Listening",
  holding: "Take your time",
  thinking: "Thinking",
  speaking: "Speaking",
  saving: "Saving the conversation",
  saveFailed: "Couldn't save the conversation",
};

const talkStatuses: ReadonlySet<ConversationStatus> = new Set([
  "listening",
  "holding",
  "thinking",
  "speaking",
]);

const notices: Record<Notice, string> = {
  startFailed: "Couldn't start the conversation. Is the server running?",
  microphoneFailed: "Couldn't use the microphone. Is it plugged in and allowed in the browser?",
  listenerFailed: "Speech recognition dropped out and the conversation stopped.",
  speakerFailed: "The conversation stopped when your partner's voice cut out.",
  replyFailed: "No reply that time. Try saying it again.",
  saveFailed: "The recording didn't come through. Nothing was saved.",
};

type Phase = "idle" | "talk" | "ended";

// Phases swap classes on one tree. Remounting would take the focus off the main button.
const layouts: Record<Phase, Record<"grid" | "orb" | "status" | "notice" | "actions", string>> = {
  idle: {
    grid: "content-center [grid-template-areas:'text'_'orb'_'actions'_'notice'_'features'] lg:pb-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:[grid-template-areas:'text_orb'_'features_orb'_'actions_actions'_'notice_notice']",
    orb: "-mx-4 mt-6 sm:mx-0 lg:-z-10 lg:-mr-16 lg:-ml-40 lg:mt-0 lg:self-center",
    status: "sr-only",
    notice: "mt-5 justify-self-center",
    actions: "mt-6 grid gap-3 sm:flex sm:justify-center sm:gap-5 lg:mt-10",
  },
  talk: {
    grid: "content-start justify-items-center text-center [grid-template-areas:'orb'_'status'_'actions'_'tools'_'notice'_'subtitles']",
    orb: "-mx-4 w-[calc(100%+2rem)] sm:mx-0 sm:w-full sm:max-w-[clamp(16rem,calc((100dvh-35rem)*1.8),36rem)]",
    status: "mt-1 flex flex-col items-center gap-3",
    notice: "mt-6",
    actions: "mt-5 flex justify-center",
  },
  ended: {
    grid: "content-start justify-items-center text-center [grid-template-areas:'orb'_'status'_'notice'_'feedback'_'actions']",
    orb: "w-full max-w-md",
    status: "mt-3 flex flex-col items-center gap-2",
    notice: "mt-5",
    actions: "mt-8 grid w-full gap-3 sm:flex sm:w-auto sm:justify-center sm:gap-5",
  },
};

function phaseOf(status: ConversationStatus): Phase {
  if (status === "idle") {
    return "idle";
  }
  return status === "ended" ? "ended" : "talk";
}

function HomePage() {
  const status = Conversation.useSelector(conversationStatus);
  const kept = Conversation.useSelector(({ context }) => context.result?.kept === true);
  const notice = Conversation.useSelector(({ context }) => context.notice);
  const sessionMinutes = Conversation.useSelector(({ context }) => context.session?.sessionMinutes);
  const sessionId = Conversation.useSelector(({ context }) => context.session?.id);
  const conversation = Conversation.useActorRef();
  const { data: settings } = useQuery(settingsQuery);
  const [subtitlesChoice, setSubtitlesChoice] = useState<boolean | null>(null);
  const subtitlesOn = subtitlesChoice ?? settings?.subtitles ?? defaultSettings.subtitles;
  const talking = talkStatuses.has(status);
  const shownNotice = talking || notice !== "replyFailed" ? notice : null;
  const endedLine = kept ? "Conversation saved" : "Nothing to save";
  const phase = phaseOf(status);
  const layout = layouts[phase];
  useHoldSpace(talking, (event) => conversation.send(event));

  return (
    <>
      <title>Triolingo</title>
      <h1 tabIndex={-1} className="sr-only">
        Home
      </h1>
      <div className={`isolate grid flex-1 ${layout.grid}`}>
        {phase === "idle" && <HeroText className="[grid-area:text] lg:self-end" />}
        {phase === "idle" && (
          <HeroFeatures className="mt-12 [grid-area:features] lg:mt-9 lg:self-start" />
        )}
        <div className={`[grid-area:orb] ${layout.orb}`}>
          <VoiceOrb status={status} levels={voiceLevels} />
        </div>
        <div className={`[grid-area:status] ${layout.status}`}>
          <output className="block text-2xl font-semibold tracking-tight">
            {status === "ended" ? endedLine : statusLines[status]}
          </output>
          {status === "ended" && !kept && shownNotice === null && (
            <p className="text-muted">You didn't say anything this time.</p>
          )}
          {talking && sessionMinutes !== undefined && (
            <SessionTimer sessionMinutes={sessionMinutes} />
          )}
        </div>
        {shownNotice !== null && (
          <p
            role="alert"
            className={`flex max-w-md items-start gap-3 rounded-2xl border border-white/12 bg-surface/80 px-4 py-3 text-left text-sm [grid-area:notice] ${layout.notice}`}
          >
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-ink" />
            {notices[shownNotice]}
          </p>
        )}
        {status === "ended" && kept && sessionId !== undefined && (
          <div className="mt-8 flex w-full justify-center [grid-area:feedback]">
            <FeedbackCard sessionId={sessionId} />
          </div>
        )}
        <div className={`[grid-area:actions] ${layout.actions}`}>
          <MainButton />
          {phase !== "talk" && <QuickSetup />}
        </div>
        {talking && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted [grid-area:tools]">
            <SubtitlesToggle on={subtitlesOn} onToggle={() => setSubtitlesChoice(!subtitlesOn)} />
            <p className="pointer-coarse:hidden">
              Hold{" "}
              <kbd className="rounded-md border border-white/15 bg-raised/70 px-1.5 py-0.5 font-sans text-ink">
                Space
              </kbd>{" "}
              to think
            </p>
          </div>
        )}
        {talking && subtitlesOn && (
          <div className="mt-6 flex w-full justify-center [grid-area:subtitles]">
            <Subtitles />
          </div>
        )}
      </div>
    </>
  );
}
