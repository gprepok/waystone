import { Button, cn } from "@waystone/ui";
import { Maximize, Minus, Plus } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MapScale } from "@waystone/schema";
import { storage } from "../../storage";
import { formatLength, niceLength } from "./measure";

/**
 * The map viewer (PLANNING.md Phase 3b, M2): pan and zoom a map's picture with the wheel, a drag,
 * a pinch, the keyboard or the buttons. Its content is laid out in the picture's own pixels, so
 * what goes on top (pins, placed maps: later steps) stays put as it zooms. Zoomed out it shows a
 * smaller copy of the picture, and a sharper one as you zoom in.
 */

export interface View {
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
export function copyFor(picture: { width: number }, shownWidth: number): number | undefined {
  const width = COPIES.find((w) => w >= shownWidth && w < picture.width);
  return width;
}

/** A point on the map, as fractions of its picture (0 to 1 from its left and top). */
export interface MapPoint {
  x: number;
  y: number;
}

/** What the layer over the map is told, to lay things out on it. */
export interface Overlay {
  /** Screen pixels per picture pixel: things that keep their size divide by it. */
  scale: number;
  /** The whole view, and the viewer's size (for what fades in as it fills the view). */
  view: View;
  viewport: { width: number; height: number };
  /** The point on the map under a place on the screen (for dragging things over it). */
  toMap: (clientX: number, clientY: number) => MapPoint;
}

/** Most a click may move before it counts as a drag. */
const CLICK_SLOP = 5;

export function MapViewer({
  picture,
  drawing,
  label,
  overlay,
  onPick,
  focus,
  initial,
  scale,
  maxScale,
  onViewChange,
  className,
}: {
  /** The map's size, and its picture if it has one. */
  picture: { width: number; height: number; asset?: string };
  /** What's drawn over (or instead of) the picture: a drawn map. */
  drawing?: ReactNode;
  label: string;
  /** What goes over the map, laid out in the picture's own pixels. */
  overlay?: (o: Overlay) => ReactNode;
  /** A click on the map itself (not a drag, not on something over it). */
  onPick?: (point: MapPoint) => void;
  /** Bring this point to the middle of the view (when it changes); with `width` (a share of the picture's), zoom to show that much. */
  focus?: MapPoint & { key: string; width?: number };
  /** Start here rather than fitted: the middle of the view (as fractions) and the zoom (1 = fitted). */
  initial?: MapPoint & { zoom: number };
  /** The map's scale, for the scale bar. */
  scale?: MapScale;
  /** How far in it may zoom, in screen pixels per picture pixel (a map with smaller maps placed on it zooms deeper). */
  maxScale?: number;
  /** Told when the view settles: its middle (as fractions of the picture) and zoom (1 = fitted). */
  onViewChange?: (at: MapPoint & { zoom: number }, view: View, viewport: { width: number; height: number }) => void;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const hint = useId();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const fitted = useRef(true);
  const started = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  // The viewer's size: fit the picture to it at first, and again on resize until moved.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth || 800;
      const height = el.clientHeight || 500;
      setSize({ width, height });
      if (!fitted.current) return;
      const fit = fitView(width, height, picture);
      if (initial && !started.current) {
        fitted.current = false;
        const scale = fit.scale * initial.zoom;
        setView({ scale, x: width / 2 - initial.x * picture.width * scale, y: height / 2 - initial.y * picture.height * scale });
      } else setView(fit);
      started.current = true;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
    // Its size, not the object: callers pass a new one each render.
  }, [picture.width, picture.height]);

  const fit = size.width ? fitView(size.width, size.height, picture) : null;
  const limits = fit ? { min: fit.scale / 2, max: Math.max(fit.scale * 2, maxScale ?? 4) } : { min: 0.01, max: maxScale ?? 4 };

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

  // Centre a point asked for (a pin opened from elsewhere), zoomed in enough to see around it.
  useEffect(() => {
    if (!focus || !size.width) return;
    fitted.current = false;
    setView((v) => {
      const base = fitView(size.width, size.height, picture);
      const scale = focus.width ? Math.min(limits.max, (size.width * 0.8) / (focus.width * picture.width)) : Math.max(v?.scale ?? base.scale, base.scale * 2);
      return { scale, x: size.width / 2 - focus.x * picture.width * scale, y: size.height / 2 - focus.y * picture.height * scale };
    });
    // Only when a new point is asked for (or once the viewer has a size to centre it in).
  }, [focus?.key, size.width > 0]);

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
  const toMap = (clientX: number, clientY: number): MapPoint => {
    const r = box.current!.getBoundingClientRect();
    const v = view ?? { scale: 1, x: 0, y: 0 };
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return { x: clamp((clientX - r.left - v.x) / v.scale / picture.width), y: clamp((clientY - r.top - v.y) / v.scale / picture.height) };
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, [data-map-item]")) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    press.current = pointers.current.size === 1 ? { ...local(e), moved: false } : null;
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const now = local(e);
    if (press.current && Math.hypot(now.x - press.current.x, now.y - press.current.y) > CLICK_SLOP) press.current.moved = true;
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
    const wasPress = pointers.current.has(e.pointerId) && press.current && !press.current.moved && pointers.current.size === 1;
    pointers.current.delete(e.pointerId);
    press.current = null;
    if (wasPress && onPick && view) onPick(toMap(e.clientX, e.clientY));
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
  const wantedUrl = picture.asset ? storage.assetUrl(picture.asset, wanted) : "";
  // The copy on screen stays until the next one has loaded, so zooming never flashes empty.
  const [shown, setShown] = useState({ asset: picture.asset, url: wantedUrl });
  const shownUrl = shown.asset === picture.asset ? shown.url : wantedUrl;

  const report = useRef(onViewChange);
  report.current = onViewChange;
  useEffect(() => {
    if (!view || !fit || !report.current) return;
    const timer = window.setTimeout(() => {
      const at = { x: (size.width / 2 - view.x) / view.scale / picture.width, y: (size.height / 2 - view.y) / view.scale / picture.height, zoom: view.scale / fit.scale };
      report.current?.(at, view, size);
    }, 250);
    return () => window.clearTimeout(timer);
    // `fit` follows `size`.
  }, [view, size, picture]);

  const percent = view && fit ? Math.round((view.scale / fit.scale) * 100) : 100;
  // The scale bar: a round length, at most 140 pixels long.
  const perPixel = view && scale ? scale.width / (picture.width * view.scale) : 0;
  const length = perPixel ? niceLength(140 * perPixel) : 0;
  const bar = length ? { length, unit: scale!.unit, px: length / perPixel } : null;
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
        "relative touch-none overflow-hidden rounded-xl border border-line bg-night select-none focus-visible:outline-2 focus-visible:outline-arcane",
        // A height of the caller's replaces the usual one (cn doesn't merge clashing classes).
        !/(^|\s)h-/.test(className ?? "") && "h-[min(72vh,48rem)]",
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
          {shownUrl && <img src={shownUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />}
          {wantedUrl && wantedUrl !== shownUrl && (
            <img src={wantedUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full opacity-0" onLoad={() => setShown({ asset: picture.asset, url: wantedUrl })} />
          )}
          {drawing && <div className="pointer-events-none absolute inset-0">{drawing}</div>}
          {overlay?.({ scale: view.scale, view, viewport: size, toMap })}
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
      <span className="absolute bottom-3 left-3 flex items-center gap-3 rounded-md bg-night/85 px-2 py-1 font-mono text-xs text-muted">
        <span aria-live="polite">{t("maps.viewer.zoom", { percent })}</span>
        {bar && (
          <span data-testid="scale-bar" className="flex items-center gap-1.5 text-ink">
            <span aria-hidden className="block h-1.5 border-x-2 border-b-2 border-ink" style={{ width: bar.px }} />
            {formatLength(bar.length, bar.unit, i18n.language)}
          </span>
        )}
      </span>
    </div>
  );
}
