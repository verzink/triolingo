import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { useEffectEvent, useId, useLayoutEffect, useRef } from "react";
import type { AudioLevels } from "../audio/level";
import type { ConversationStatus } from "../conversation/machine";
import { useReducedMotion } from "../motion";
import { blobPath } from "./blob";
import { poses } from "./poses";

gsap.registerPlugin(useGSAP);

const labels: Record<ConversationStatus, string> = {
  idle: "Your partner is ready to talk",
  starting: "Your partner is getting ready",
  listening: "Your partner is listening",
  holding: "Your partner is waiting for you",
  thinking: "Your partner is thinking",
  speaking: "Your partner is speaking",
  saving: "Your partner is wrapping up",
  saveFailed: "Your partner looks worried",
  ended: "Your partner looks happy",
};

const paint = {
  highlight: "color-mix(in oklch, var(--color-accent) 35%, white)",
  body: "color-mix(in oklch, var(--color-accent) 62%, white)",
  edge: "var(--color-accent)",
  face: "color-mix(in oklch, var(--color-accent) 22%, black)",
  blush: "color-mix(in oklch, var(--color-accent) 20%, oklch(75% 0.15 15))",
  shadow: "color-mix(in oklch, var(--color-accent) 15%, black)",
};

const ground = 176;
const radius = 64;
const eyeLine = 115;
const mouthLine = 130;
const blinkPause = gsap.utils.random(2, 6, true);

function figureTransform(stretch: number, grow: number, tilt: number, lift: number): string {
  const width = grow * (1.05 - 0.6 * stretch);
  const height = grow * (0.95 + stretch);
  return `translate(100 ${ground - lift}) rotate(${tilt}) scale(${width} ${height}) translate(-100 ${-ground})`;
}

function mouthPath(smile: number, open: number): string {
  const corner = mouthLine - 3 * smile;
  const upperLip = mouthLine + 6 * smile;
  const lowerLip = upperLip + 16 * open;
  const spread = 4 + 3 * open;
  return `M 92 ${corner} C 96 ${upperLip} 104 ${upperLip} 108 ${corner} C ${100 + spread} ${lowerLip} ${100 - spread} ${lowerLip} 92 ${corner} Z`;
}

export function Avatar({ status, levels }: { status: ConversationStatus; levels: AudioLevels }) {
  const id = useId();
  const reduced = useReducedMotion();
  const pose = useRef({ ...poses[status] });
  const shadow = useRef<SVGEllipseElement>(null);
  const figure = useRef<SVGGElement>(null);
  const body = useRef<SVGPathElement>(null);
  const face = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const mouth = useRef<SVGPathElement>(null);
  const partnerLevel = useEffectEvent(() => levels.partner());
  const learnerLevel = useEffectEvent(() =>
    status === "listening" || status === "holding" ? levels.microphone() : 0,
  );

  useLayoutEffect(() => {
    const tween = gsap.to(pose.current, {
      ...poses[status],
      duration: reduced ? 0 : 0.5,
      ease: "power2.out",
    });
    return () => {
      tween.kill();
    };
  }, [status, reduced]);

  useGSAP(
    () => {
      const motion = reduced ? 0 : 1;
      const smoothed = { partner: 0, learner: 0 };
      const toPartner = gsap.quickTo(smoothed, "partner", { duration: reduced ? 0.4 : 0.12 });
      const toLearner = gsap.quickTo(smoothed, "learner", { duration: 0.3 });
      const blink = { open: 1 };
      const outline = { cx: 100, cy: ground - radius, radius, wobble: 0, energy: 0, time: 0 };
      let breath = 0;

      const draw = (time: number) => {
        const { gazeX, gazeY, lift, tilt, eyeOpen, smile, wobble } = pose.current;
        const lean = motion * smoothed.learner;
        const eyeScale = eyeOpen * blink.open * (1 + 0.12 * lean);
        const shadowSize = 1 - lift / 25;
        outline.wobble = motion * wobble;
        outline.energy = motion * smoothed.partner;
        outline.time = time;
        body.current?.setAttribute("d", blobPath(outline));
        figure.current?.setAttribute(
          "transform",
          figureTransform(0.025 * motion * Math.sin(breath), 1 + 0.035 * lean, tilt, lift),
        );
        face.current?.setAttribute("transform", `translate(${gazeX} ${gazeY + 3 * lean})`);
        eyes.current?.setAttribute(
          "transform",
          `matrix(1 0 0 ${eyeScale} 0 ${eyeLine * (1 - eyeScale)})`,
        );
        mouth.current?.setAttribute("d", mouthPath(smile, (reduced ? 0.5 : 1) * smoothed.partner));
        shadow.current?.setAttribute(
          "transform",
          `matrix(${shadowSize} 0 0 ${shadowSize} ${100 * (1 - shadowSize)} ${ground * (1 - shadowSize)})`,
        );
        shadow.current?.setAttribute("opacity", `${shadowSize}`);
      };

      const tick = (time: number, deltaTime: number) => {
        toPartner(partnerLevel());
        toLearner(learnerLevel());
        breath += (deltaTime / 1000) * 2 * Math.PI * pose.current.breathRate;
        draw(time);
      };

      if (!reduced) {
        const blinking = gsap.to(blink, {
          open: 0.1,
          duration: 0.07,
          ease: "power1.in",
          yoyo: true,
          repeat: 1,
          delay: blinkPause(),
          onComplete: () => {
            blinking.delay(blinkPause()).restart(true);
          },
        });
      }
      draw(gsap.ticker.time);
      gsap.ticker.add(tick);
      return () => gsap.ticker.remove(tick);
    },
    { dependencies: [reduced], revertOnUpdate: true },
  );

  const bodyFill = `${id}body`;
  const shadowFill = `${id}shadow`;
  const blushFill = `${id}blush`;
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={labels[status]} className="w-full">
      <defs>
        <radialGradient id={bodyFill} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" style={{ stopColor: paint.highlight }} />
          <stop offset="0.55" style={{ stopColor: paint.body }} />
          <stop offset="1" style={{ stopColor: paint.edge }} />
        </radialGradient>
        <radialGradient id={shadowFill}>
          <stop offset="0" style={{ stopColor: paint.shadow, stopOpacity: 0.4 }} />
          <stop offset="1" style={{ stopColor: paint.shadow, stopOpacity: 0 }} />
        </radialGradient>
        <radialGradient id={blushFill}>
          <stop offset="0" style={{ stopColor: paint.blush, stopOpacity: 0.75 }} />
          <stop offset="1" style={{ stopColor: paint.blush, stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <ellipse
        ref={shadow}
        cx="100"
        cy={ground}
        rx="56"
        ry="8"
        style={{ fill: `url(#${shadowFill})` }}
      />
      <g ref={figure}>
        <path ref={body} style={{ fill: `url(#${bodyFill})` }} />
        <g ref={face} style={{ fill: paint.face }}>
          <ellipse cx="65" cy="128" rx="11" ry="6.5" style={{ fill: `url(#${blushFill})` }} />
          <ellipse cx="135" cy="128" rx="11" ry="6.5" style={{ fill: `url(#${blushFill})` }} />
          <g ref={eyes}>
            <ellipse cx="78" cy={eyeLine} rx="8.2" ry="11" />
            <ellipse cx="122" cy={eyeLine} rx="8.2" ry="11" />
            <circle cx="80.8" cy={eyeLine - 4.2} r="2.9" style={{ fill: "white" }} />
            <circle cx="124.8" cy={eyeLine - 4.2} r="2.9" style={{ fill: "white" }} />
          </g>
          <path
            ref={mouth}
            style={{
              stroke: paint.face,
              strokeWidth: 3.6,
              strokeLinecap: "round",
              strokeLinejoin: "round",
            }}
          />
        </g>
      </g>
    </svg>
  );
}
