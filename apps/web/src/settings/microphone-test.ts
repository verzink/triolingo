import { useEffect, useEffectEvent, useState } from "react";
import { type Microphone, openMicrophone } from "../audio/microphone";

const ignoreChunk = () => {};

export function useMicrophoneTest(
  microphoneId: string | null,
  onOpen: () => void,
): { state: "off" | "on" | "failed"; level: number; toggle: () => void } {
  const [on, setOn] = useState(false);
  const [failure, setFailure] = useState<{ microphoneId: string | null } | null>(null);
  const [level, setLevel] = useState(0);
  const onOpened = useEffectEvent(onOpen);

  useEffect(() => {
    const run = new AbortController();
    const { signal } = run;
    const follow = (microphone: Microphone) => {
      if (signal.aborted) {
        void microphone.stop();
        return;
      }
      let frame = 0;
      const measure = () => {
        setLevel(Math.round(microphone.level() * 100));
        frame = requestAnimationFrame(measure);
      };
      signal.addEventListener("abort", () => {
        cancelAnimationFrame(frame);
        void microphone.stop();
        setLevel(0);
      });
      onOpened();
      measure();
    };
    const fail = () => {
      if (!signal.aborted) {
        setOn(false);
        setFailure({ microphoneId });
      }
    };
    if (on) {
      openMicrophone({ deviceId: microphoneId, onChunk: ignoreChunk, onEnded: fail }).then(
        follow,
        fail,
      );
    }
    return () => run.abort();
  }, [on, microphoneId]);

  const failed = failure !== null && failure.microphoneId === microphoneId;
  return {
    state: on ? "on" : failed ? "failed" : "off",
    level,
    toggle: () => {
      setFailure(null);
      setOn(!on);
    },
  };
}
