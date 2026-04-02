import { Meter } from "@base-ui/react/meter";
import { Mic, Square } from "lucide-react";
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
        className="mt-3 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1 text-sm font-medium transition-colors hover:bg-canvas"
        onClick={toggle}
      >
        <Icon aria-hidden className="size-4" />
        {state === "on" ? "Stop the test" : "Test the microphone"}
      </button>
      {state === "on" && (
        <Meter.Root value={level} className="mt-3 max-w-xs">
          <Meter.Label className="text-sm">Microphone level</Meter.Label>
          <Meter.Track className="mt-1 h-2.5 overflow-hidden rounded-full border border-muted bg-surface">
            <Meter.Indicator className="h-full bg-accent" />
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
