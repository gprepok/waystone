import { useEffect, useRef } from "react";
import { cn } from "../cn";

export interface StarfieldProps {
  className?: string;
  /** Stars per 10,000 px² (default 3.5). */
  density?: number;
  /** Twinkle animation; automatically off with prefers-reduced-motion. */
  animate?: boolean;
}

const FPS = 24; // twinkling is slow; no need to repaint at 60 fps
const MAX_DPR = 2;

/**
 * The night sky behind Arcane Night. Cheap by design: repaints at 24 fps, stops when the tab is
 * hidden, draws once and stops entirely when motion is reduced.
 */
export function Starfield({ className, density = 3.5, animate = true }: StarfieldProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = !animate || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stars: { x: number; y: number; r: number; p: number; s: number; warm: boolean }[] = [];
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(((w * h) / 10_000) * density);
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() < 0.08 ? Math.random() * 0.8 + 1 : Math.random() * 0.9 + 0.25,
        p: Math.random() * Math.PI * 2,
        s: 0.3 + Math.random() * 1.1,
        warm: Math.random() < 0.06,
      }));
      draw(performance.now());
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const a = still ? 0.55 : 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(s.p + (t / 1000) * s.s));
        ctx.fillStyle = s.warm ? `rgba(255,200,160,${a})` : `rgba(220,212,255,${a})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 1000 / FPS) return;
      last = t;
      draw(t);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!still && document.visibilityState === "visible") raf = requestAnimationFrame(loop);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [animate, density]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 size-full", className)}
    />
  );
}
