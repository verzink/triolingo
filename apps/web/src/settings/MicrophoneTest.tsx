import { Meter } from "@base-ui/react/meter";
import { Mic, Square } from "lucide-react";
import { outlineButton } from "../ui/outline-button";
import { useMicrophoneTest } from "./microphone-test";

export function MicrophoneTest({
  microphoneId,
  onOpen,
}: {
  microphoneId: string | null;
  onOpen: () => void;
}) {
  const { state, level, toggle } = useMicrophoneTest(microphoneId, onOpen);
  const Icon = state === "on" ? Square : Mic;

  return (
    <>
      <button
        type="button"
        className={`mt-3 inline-flex items-center gap-2 ${outlineButton}`}
        onClick={toggle}
      >
        <Icon aria-hidden className="size-4" />
        {state === "on" ? "Stop the test" : "Test the microphone"}
      </button>
      {state === "on" && (
        <Meter.Root value={level} className="mt-4 max-w-xs">
          <Meter.Label className="text-sm text-muted">Microphone level</Meter.Label>
          <Meter.Track className="mt-1.5 h-2.5 overflow-hidden rounded-full border border-white/12 bg-field">
            <Meter.Indicator className="h-full rounded-full bg-linear-to-r from-cyan to-accent-bright forced-colors:bg-[Highlight] forced-colors:bg-none forced-colors:forced-color-adjust-none" />
          </Meter.Track>
        </Meter.Root>
      )}
      {state === "failed" && (
        <p role="alert" className="mt-2 text-sm">
          Couldn't use this microphone. Check that it's connected and that your browser is allowed
          to use it.
        </p>
      )}
    </>
  );
}
