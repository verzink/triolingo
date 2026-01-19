import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { settingsQuery } from "../api/queries";
import { Avatar } from "../avatar/Avatar";
import { Conversation, voiceLevels } from "../conversation/context";
import { type ConversationStatus, conversationStatus, type Notice } from "../conversation/machine";
import { FeedbackCard } from "../home/FeedbackCard";
import { useHoldSpace } from "../home/hold-space";
import { MainButton } from "../home/MainButton";
import { SessionTimer } from "../home/SessionTimer";
import { Subtitles, SubtitlesToggle } from "../home/Subtitles";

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

const endings = {
  saved: { line: "Conversation saved", detail: null },
  empty: { line: "Nothing to save", detail: "You didn't say anything this time." },
};

const notices: Record<Notice, string> = {
  startFailed: "Couldn't start the conversation. Check that the server is running and try again.",
  microphoneFailed: "Couldn't use the microphone. Allow access to it in the browser and try again.",
  listenerFailed: "The connection to speech recognition failed, so the conversation stopped.",
  speakerFailed: "The connection to your partner's voice failed, so the conversation stopped.",
  replyFailed: "Your partner couldn't answer that time. Try saying it again.",
  saveFailed: "The recording didn't come through, so this conversation couldn't be saved.",
};

function HomePage() {
  const status = Conversation.useSelector(conversationStatus);
  const kept = Conversation.useSelector(({ context }) => context.result?.kept === true);
  const notice = Conversation.useSelector(({ context }) => context.notice);
  const sessionMinutes = Conversation.useSelector(({ context }) => context.session?.sessionMinutes);
  const sessionId = Conversation.useSelector(({ context }) => context.session?.id);
  const conversation = Conversation.useActorRef();
  const { data: settings } = useQuery(settingsQuery);
  const [subtitlesChoice, setSubtitlesChoice] = useState<boolean | null>(null);
  const subtitlesOn = subtitlesChoice ?? settings?.subtitles ?? true;
  const talking = talkStatuses.has(status);
  const shownNotice = talking || notice !== "replyFailed" ? notice : null;
  const ending = kept ? endings.saved : endings.empty;
  useHoldSpace(talking, (event) => conversation.send(event));

  return (
    <>
      <title>triolingo</title>
      <h1 className="sr-only">Home</h1>
      <div className="flex flex-col items-center gap-6 text-center">
        <div className="w-64 max-w-full">
          <Avatar status={status} levels={voiceLevels} />
        </div>
        <div className="min-h-13">
          <output className="block text-lg font-medium">
            {status === "ended" ? ending.line : statusLines[status]}
          </output>
          {status === "ended" && ending.detail !== null && shownNotice === null && (
            <p className="text-muted">{ending.detail}</p>
          )}
        </div>
        <div className="relative mb-6 flex size-24 items-center justify-center">
          <MainButton />
          {talking && sessionMinutes !== undefined && (
            <SessionTimer sessionMinutes={sessionMinutes} />
          )}
        </div>
        {status === "ended" && kept && sessionId !== undefined && (
          <FeedbackCard sessionId={sessionId} />
        )}
        {talking && (
          <div className="flex items-center gap-6 text-sm text-muted">
            <SubtitlesToggle on={subtitlesOn} onToggle={() => setSubtitlesChoice(!subtitlesOn)} />
            <p>
              Hold <kbd className="rounded-sm border border-line px-1 font-sans">Space</kbd> to
              think
            </p>
          </div>
        )}
        {shownNotice !== null && (
          <p
            role="alert"
            className="max-w-md rounded-lg border border-line bg-surface px-4 py-3 text-sm"
          >
            {notices[shownNotice]}
          </p>
        )}
        {talking && subtitlesOn && <Subtitles />}
      </div>
    </>
  );
}
