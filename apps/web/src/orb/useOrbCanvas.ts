import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import type { ConversationStatus } from "../conversation/machine";
import { createOrbRenderer } from "./renderer";
import { advanceScene, composeFrame, createFrame, createScene } from "./scene";

const maxPixelRatio = 2;
// A long gap (a throttled tab, a paused debugger) shouldn't fling the springs.
const maxStep = 0.1;

type Options = {
  status: ConversationStatus;
  still: boolean;
  zoom: number;
  pace: number;
  level: () => number;
  onFail: () => void;
};

export function useOrbCanvas(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  { status, still, zoom, pace, level, onFail }: Options,
) {
  const currentStatus = useEffectEvent(() => status);
  const readLevel = useEffectEvent(() => level());
  const fail = useEffectEvent(() => onFail());
  const redraw = useRef<((status: ConversationStatus) => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return undefined;
    }
    const renderer = createOrbRenderer(canvas);
    if (renderer === null) {
      fail();
      return undefined;
    }
    const frame = createFrame(zoom);
    let scene = createScene(currentStatus(), pace);
    let request = 0;
    let last = 0;
    let visible = true;
    let lost = false;

    const paint = () => {
      composeFrame(scene, frame);
      renderer.draw(frame);
    };
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      const dt = last === 0 ? 0 : Math.min((now - last) / 1000, maxStep);
      last = now;
      advanceScene(scene, dt, currentStatus(), readLevel());
      paint();
    };
    const run = () => {
      if (still || lost || !visible || document.hidden) {
        cancelAnimationFrame(request);
        request = 0;
      } else if (request === 0) {
        last = 0;
        request = requestAnimationFrame(tick);
      }
    };
    const fit = (width: number, height: number) => {
      const ratio = Math.min(devicePixelRatio, maxPixelRatio);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      paint();
    };
    const resizing = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        fit(entry.contentRect.width, entry.contentRect.height);
      }
    });
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      run();
    });
    const loseContext = (event: Event) => {
      event.preventDefault();
      lost = true;
      run();
    };
    const restoreContext = () => {
      lost = false;
      renderer.restore();
      paint();
      run();
    };

    redraw.current = (next) => {
      scene = createScene(next, pace);
      paint();
    };
    fit(canvas.clientWidth, canvas.clientHeight);
    resizing.observe(canvas);
    sight.observe(canvas);
    document.addEventListener("visibilitychange", run);
    canvas.addEventListener("webglcontextlost", loseContext);
    canvas.addEventListener("webglcontextrestored", restoreContext);
    run();

    return () => {
      cancelAnimationFrame(request);
      resizing.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", run);
      canvas.removeEventListener("webglcontextlost", loseContext);
      canvas.removeEventListener("webglcontextrestored", restoreContext);
      redraw.current = null;
      renderer.dispose();
      // StrictMode remounts reuse the canvas. Release the context only once the canvas has left
      // the page, or contexts pile up across navigations.
      setTimeout(() => {
        if (!canvas.isConnected) {
          renderer.release();
        }
      });
    };
  }, [canvasRef, still, zoom, pace]);

  useEffect(() => {
    if (still) {
      redraw.current?.(status);
    }
  }, [still, status]);
}
