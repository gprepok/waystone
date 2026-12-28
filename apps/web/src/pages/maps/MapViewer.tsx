import type { Picture } from "@waystone/schema";
import { Button, cn } from "@waystone/ui";
import { Maximize, Minus, Plus } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { storage } from "../../storage";

/**
 * The map viewer (PLANNING.md Phase 3b, M2): pan and zoom a map's picture with the wheel, a drag,
 * a pinch, the keyboard or the buttons. Its content is laid out in the picture's own pixels, so
 * what goes on top (pins, placed maps: later steps) stays put as it zooms. Zoomed out it shows a
 * smaller copy of the picture, and a sharper one as you zoom in.
 */

interface View {
  /** Screen pixels per picture pixel. */
  scale: number;
  /** Where the picture's top-left corner is, in the viewer's pixels. */
  x: number;
  y: number;
}

/** The smaller copies the server makes (storage/assets.py). */
const COPIES = [256, 1024, 2048];
const KEY_PAN = 80;
const STEP = 1.5;

export function fitView(width: number, height: number, picture: { width: number; height: number }): View {
  const scale = Math.min(width / picture.width, height / picture.height);
  return { scale, x: (width - picture.width * scale) / 2, y: (height - picture.height * scale) / 2 };
}

/** The copy to load to show the picture `shownWidth` device pixels wide: the smallest that's sharp enough. */
export function copyFor(picture: Picture, shownWidth: number): number | undefined {
  const width = COPIES.find((w) => w >= shownWidth && w < picture.width);
  return width;
}

export function MapViewer({ picture, label, children, className }: { picture: Picture; label: string; children?: ReactNode; className?: string }) {
  const { t } = useTranslation();
  const hint = useId();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const fitted = useRef(true);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // The viewer's size: fit the picture to it at first, and again on resize until moved.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth || 800;
      const height = el.clientHeight || 500;
      setSize({ width, height });
      if (fitted.current) setView(fitView(width, height, picture));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [picture]);

  const fit = size.width ? fitView(size.width, size.height, picture) : null;
  const limits = fit ? { min: fit.scale / 2, max: Math.max(fit.scale * 2, 4) } : { min: 0.01, max: 4 };

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) => {
      fitted.current = false;
      setView((v) => {
        if (!v) return v;
        const scale = Math.min(limits.max, Math.max(limits.min, v.scale * factor));
        const k = scale / v.scale;
        return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      });
    },
    [limits.max, limits.min],
  );
  const pan = (dx: number, dy: number) => {
    fitted.current = false;
    setView((v) => v && { ...v, x: v.x + dx, y: v.y + dy });
  };
  const reset = () => {
    fitted.current = true;
    if (fit) setView(fit);
  };

  // The wheel (and a trackpad's pinch, which arrives as a wheel with Ctrl) zooms at the pointer.
  // React's wheel listener is passive, so it can't stop the page from scrolling: listen directly.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const local = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const now = local(e);
    const others = [...pointers.current.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    if (others.length === 0) {
      pan(now.x - before.x, now.y - before.y);
    } else {
      // Two fingers: zoom by how far apart they move, at the point between them.
      const other = others[0]!;
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const is = Math.hypot(now.x - other.x, now.y - other.y);
      if (was > 0) zoomAt(is / was, (now.x + other.x) / 2, (now.y + other.y) / 2);
      pan((now.x - before.x) / 2, (now.y - before.y) / 2);
    }
    pointers.current.set(e.pointerId, now);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const centre = { x: size.width / 2, y: size.height / 2 };
    const keys: Record<string, () => void> = {
      "+": () => zoomAt(STEP, centre.x, centre.y),
      "=": () => zoomAt(STEP, centre.x, centre.y),
      "-": () => zoomAt(1 / STEP, centre.x, centre.y),
      "0": reset,
      ArrowLeft: () => pan(KEY_PAN, 0),
      ArrowRight: () => pan(-KEY_PAN, 0),
      ArrowUp: () => pan(0, KEY_PAN),
      ArrowDown: () => pan(0, -KEY_PAN),
    };
    const run = keys[e.key];
    if (!run || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    run();
  };

  // The copy to show: sharp enough for how large the picture is on screen right now.
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const wanted = view ? copyFor(picture, picture.width * view.scale * dpr) : COPIES[0];
  const wantedUrl = storage.assetUrl(picture.asset, wanted);
  // The copy on screen stays until the next one has loaded, so zooming never flashes empty.
  const [shown, setShown] = useState({ asset: picture.asset, url: wantedUrl });
  const shownUrl = shown.asset === picture.asset ? shown.url : wantedUrl;

  const percent = view && fit ? Math.round((view.scale / fit.scale) * 100) : 100;
  return (
    <div
      ref={box}
      role="region"
      aria-roledescription={t("maps.viewer.role")}
      aria-label={label}
      aria-describedby={hint}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={cn(
        "relative h-[min(72vh,48rem)] touch-none overflow-hidden rounded-xl border border-line bg-night select-none focus-visible:outline-2 focus-visible:outline-arcane",
        className,
      )}
      style={{ cursor: pointers.current.size ? "grabbing" : "grab" }}
    >
      {view && (
        <div
          data-testid="map-content"
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: picture.width, height: picture.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          <img src={shownUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
          {wantedUrl !== shownUrl && (
            <img src={wantedUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full opacity-0" onLoad={() => setShown({ asset: picture.asset, url: wantedUrl })} />
          )}
          {children}
        </div>
      )}
      <p id={hint} className="sr-only">
        {t("maps.viewer.hint")}
      </p>
      <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
        <Button size="icon" aria-label={t("maps.viewer.zoomIn")} onClick={() => zoomAt(STEP, size.width / 2, size.height / 2)}>
          <Plus />
        </Button>
        <Button size="icon" aria-label={t("maps.viewer.zoomOut")} onClick={() => zoomAt(1 / STEP, size.width / 2, size.height / 2)}>
          <Minus />
        </Button>
        <Button size="icon" aria-label={t("maps.viewer.fit")} onClick={reset}>
          <Maximize />
        </Button>
      </div>
      <span aria-live="polite" className="absolute bottom-3 left-3 rounded-md bg-night/85 px-2 py-1 font-mono text-xs text-muted">
        {t("maps.viewer.zoom", { percent })}
      </span>
    </div>
  );
}
