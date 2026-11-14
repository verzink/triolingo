import { gsap } from "gsap";
import { useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "../motion";

const drawSeconds = 0.8;

export function AverageLine({ d }: { d: string | undefined }) {
  const reduced = useReducedMotion();
  const path = useRef<SVGPathElement>(null);

  useLayoutEffect(() => {
    const element = path.current;
    if (reduced || element === null) {
      return undefined;
    }
    const tween = gsap.fromTo(
      element,
      { attr: { "stroke-dashoffset": 1 } },
      { attr: { "stroke-dashoffset": 0 }, duration: drawSeconds, ease: "power2.out" },
    );
    return () => {
      tween.kill();
      element.removeAttribute("stroke-dashoffset");
    };
  }, [reduced]);

  return (
    <path
      ref={path}
      d={d}
      pathLength={1}
      strokeDasharray={1}
      className="fill-none stroke-chart-line drop-shadow-[0_0_6px_var(--color-accent-bright)]"
      strokeWidth={2.5}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
}
