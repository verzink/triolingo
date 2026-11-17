import { type RefObject, useEffect } from "react";
import { advanceSnow, createSnow, flakeOpacity } from "./snow";

const maxPixelRatio = 2;
// Flakes drift a few pixels a second, so 30 frames look as smooth as 120 and cost far less.
const frameMs = 1000 / 30;
// A long gap (a throttled tab, a paused debugger) would respawn every flake at once.
const maxStep = 0.1;

export function useSnowCanvas(canvasRef: RefObject<HTMLCanvasElement | null>, still: boolean) {
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d") ?? null;
    if (canvas === null || context === null) {
      return undefined;
    }
    let snow = createSnow(0, 0, Math.random);
    let request = 0;
    let last = 0;
    let visible = true;

    const paint = () => {
      context.clearRect(0, 0, snow.width, snow.height);
      for (const flake of snow.flakes) {
        context.globalAlpha = flakeOpacity(flake);
        context.fillRect(flake.x, flake.y, flake.size, flake.size);
      }
    };
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (now - last < frameMs) {
        return;
      }
      const dt = last === 0 ? 0 : Math.min((now - last) / 1000, maxStep);
      last = now;
      advanceSnow(snow, dt, Math.random);
      paint();
    };
    const run = () => {
      if (still || !visible || document.hidden) {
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
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.fillStyle = "#fff";
      snow = createSnow(width, height, Math.random);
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

    fit(canvas.clientWidth, canvas.clientHeight);
    resizing.observe(canvas);
    sight.observe(canvas);
    document.addEventListener("visibilitychange", run);
    run();

    return () => {
      cancelAnimationFrame(request);
      resizing.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", run);
    };
  }, [canvasRef, still]);
}
