/**
 * Moments: short, celebratory (or ominous) effects for critical points in play —
 * a natural 20, a natural 1, a level up, a finished character.
 *
 * Performance: nothing exists until the first moment. One shared canvas is created lazily and its
 * animation loop only runs while particles are alive; DOM effects are CSS animations.
 * Accessibility: "reduced" (default when the OS asks for reduced motion) keeps only a soft glow on
 * the element; "off" disables everything. Moments never carry information that isn't also in the UI.
 */

export type MomentKind = "critical" | "fumble" | "levelUp" | "triumph";
export type EffectsLevel = "full" | "reduced" | "off";

export interface MomentOptions {
  /** Element (or viewport point) the moment comes from. Defaults to the viewport centre. */
  origin?: Element | { x: number; y: number };
}

const MAX_PARTICLES = 400;
const MAX_DPR = 2;

const COLORS = {
  arcane: ["#a585ff", "#c9b8ff", "#8d6bff", "#ebe8fb"],
  ember: ["#ff9d5c", "#ffb788", "#ffd7a8", "#a585ff"],
  ash: ["#77739f", "#4c4970", "#a29ec9"],
} as const;

let level: EffectsLevel | null = null;

/** Current effects level; defaults to "reduced" if the OS prefers reduced motion, else "full". */
export function getEffectsLevel(): EffectsLevel {
  if (level) return level;
  const reduce =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return reduce ? "reduced" : "full";
}

export function setEffectsLevel(next: EffectsLevel | null): void {
  level = next;
}

// --- particles ---------------------------------------------------------------------------------

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // seconds left
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  glow: boolean;
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let running = false;
let lastTime = 0;

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (ctx && canvas?.isConnected) return ctx;
  // A delayed burst can fire after the page is gone (a test's teardown).
  if (typeof document === "undefined") return null;
  canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    pointerEvents: "none",
    zIndex: "2147483002",
  });
  document.body.append(canvas);
  ctx = canvas.getContext("2d");
  resize();
  addEventListener("resize", resize);
  return ctx;
}

function resize(): void {
  if (!canvas || !ctx) return;
  const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function frame(now: number): void {
  if (!ctx) return;
  const dt = Math.min((now - lastTime) / 1000, 1 / 20); // clamp after tab switches
  lastTime = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.globalCompositeOperation = "lighter";

  particles = particles.filter((p) => (p.life -= dt) > 0);
  for (const p of particles) {
    p.vx *= 1 - p.drag * dt;
    p.vy = p.vy * (1 - p.drag * dt) + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const t = p.life / p.maxLife; // 1 → 0
    ctx.globalAlpha = Math.min(1, t * 1.6);
    ctx.fillStyle = p.color;
    if (p.glow) {
      ctx.shadowBlur = 12;
      ctx.shadowColor = p.color;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  if (particles.length) requestAnimationFrame(frame);
  else {
    running = false;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
  }
}

function emit(list: Particle[]): void {
  if (!ensureCanvas()) return;
  particles.push(...list);
  if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
  if (!running) {
    running = true;
    lastTime = performance.now();
    requestAnimationFrame(frame);
  }
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;

function burst(x: number, y: number, count: number, colors: readonly string[], speed: number) {
  return Array.from({ length: count }, (): Particle => {
    const angle = rand(0, Math.PI * 2);
    const v = rand(speed * 0.35, speed);
    const life = rand(0.6, 1.3);
    return {
      x,
      y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      life,
      maxLife: life,
      size: rand(1.2, 3.2),
      color: pick(colors),
      gravity: 320,
      drag: 2.2,
      glow: Math.random() < 0.35,
    };
  });
}

function motes(x: number, y: number, count: number, colors: readonly string[], spread: number, rise: number) {
  return Array.from({ length: count }, (): Particle => {
    const life = rand(0.9, 1.8);
    return {
      x: x + rand(-spread, spread),
      y: y + rand(-spread * 0.3, spread * 0.3),
      vx: rand(-20, 20),
      vy: rand(-rise, -rise * 0.4),
      life,
      maxLife: life,
      size: rand(1, 2.6),
      color: pick(colors),
      gravity: rise < 0 ? 60 : -10,
      drag: 0.8,
      glow: true,
    };
  });
}

// --- DOM helpers -------------------------------------------------------------------------------

function originPoint(origin: MomentOptions["origin"]): { x: number; y: number; el?: Element } {
  if (origin && "getBoundingClientRect" in origin) {
    const r = origin.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, el: origin };
  }
  return origin ?? { x: innerWidth / 2, y: innerHeight / 2 };
}

function flashClass(el: Element | undefined, cls: string): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth; // restart the animation if it is already running
  el.classList.add(cls);
  el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}

function wash(tone: "ember" | "arcane" | "dim"): void {
  const div = document.createElement("div");
  div.className = "ws-moment-wash";
  div.dataset.tone = tone;
  div.setAttribute("aria-hidden", "true");
  document.body.append(div);
  div.addEventListener("animationend", () => div.remove(), { once: true });
  setTimeout(() => div.remove(), 2000); // safety net if animations are disabled
}

const RUNE_SVG = `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
  <circle cx="50" cy="50" r="46" pathLength="1"/>
  <circle cx="50" cy="50" r="38" pathLength="1" stroke-width="0.6"/>
  <path pathLength="1" d="M50 4 L50 14 M50 86 L50 96 M4 50 L14 50 M86 50 L96 50 M17.5 17.5 L24.6 24.6 M75.4 75.4 L82.5 82.5 M82.5 17.5 L75.4 24.6 M24.6 75.4 L17.5 82.5"/>
  <path pathLength="1" d="M50 22 L74 64 L26 64 Z M50 78 L26 36 L74 36 Z" stroke-width="0.8"/>
</svg>`;

function runes(x: number, y: number, size: number): void {
  const div = document.createElement("div");
  div.className = "ws-moment-runes";
  Object.assign(div.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
  div.innerHTML = RUNE_SVG;
  document.body.append(div);
  div.addEventListener("animationend", (e) => e.target === div && div.remove());
  setTimeout(() => div.remove(), 2500);
}

// --- public API --------------------------------------------------------------------------------

/** Play a moment. Safe to call anywhere, any number of times; it never throws. */
export function playMoment(kind: MomentKind, options: MomentOptions = {}): void {
  const effects = getEffectsLevel();
  if (effects === "off" || typeof document === "undefined") return;
  try {
    const { x, y, el } = originPoint(options.origin);
    const reduced = effects === "reduced";

    switch (kind) {
      case "critical":
        flashClass(el, "ws-moment-glow-ember");
        if (reduced) return;
        wash("ember");
        emit(burst(x, y, 110, COLORS.ember, 620));
        setTimeout(() => emit(motes(x, y, 24, COLORS.ember, 40, 120)), 120);
        return;
      case "fumble":
        flashClass(el, "ws-moment-glow");
        if (reduced) return;
        flashClass(el, "ws-moment-shake");
        wash("dim");
        emit(motes(x, y, 18, COLORS.ash, 30, -60)); // ash drifts down
        return;
      case "levelUp": {
        flashClass(el, "ws-moment-glow");
        if (reduced) return;
        const size = el ? Math.max(140, Math.min(320, el.getBoundingClientRect().width * 1.4)) : 260;
        runes(x, y, size);
        wash("arcane");
        emit(motes(x, y + size * 0.3, 60, COLORS.arcane, size * 0.4, 160));
        return;
      }
      case "triumph":
        flashClass(el, "ws-moment-glow");
        if (reduced) return;
        wash("arcane");
        emit(burst(x, y, 140, COLORS.arcane, 700));
        setTimeout(() => emit(burst(x, y, 60, COLORS.ember, 420)), 160);
        return;
    }
  } catch (err) {
    console.error("Moment failed", err); // effects must never break the app
  }
}
