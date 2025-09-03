import { useEffect, useEffectEvent } from "react";

type HoldEvent = { type: "HOLD" } | { type: "RELEASE" };

export function useHoldSpace(active: boolean, send: (event: HoldEvent) => void) {
  const onHoldEvent = useEffectEvent(send);

  useEffect(() => {
    const listeners = new AbortController();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        event.preventDefault();
        if (!event.repeat) {
          onHoldEvent({ type: "HOLD" });
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        event.preventDefault();
        onHoldEvent({ type: "RELEASE" });
      }
    };
    if (active) {
      const options = { signal: listeners.signal };
      window.addEventListener("keydown", onKeyDown, options);
      window.addEventListener("keyup", onKeyUp, options);
      window.addEventListener("blur", () => onHoldEvent({ type: "RELEASE" }), options);
    }
    return () => listeners.abort();
  }, [active]);
}
