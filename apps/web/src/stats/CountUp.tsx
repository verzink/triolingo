import { gsap } from "gsap";
import { useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "../motion";

const countSeconds = 0.8;

export function CountUp({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const output = useRef<HTMLSpanElement>(null);
  const onScreen = useRef(0);

  useLayoutEffect(() => {
    const show = (number: number) => {
      onScreen.current = number;
      if (output.current !== null) {
        output.current.textContent = Math.round(number).toLocaleString("en-GB");
      }
    };
    const count = { number: onScreen.current };
    show(count.number);
    const tween = gsap.to(count, {
      number: value,
      duration: reduced ? 0 : countSeconds,
      ease: "power2.out",
      onUpdate: () => show(count.number),
    });
    return () => {
      tween.kill();
    };
  }, [value, reduced]);

  return <span ref={output} />;
}
