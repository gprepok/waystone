import { useEffect, useRef } from "react";

/**
 * The action bar's reach into Play's panels (PLANNING.md Phase 3.11). Each panel keeps its own
 * actions (the clock passes time, the scene moves the party, the fight moves to the next turn);
 * the bar asks for one by name, and the panel that knows it does it.
 */

export type PlayAction = "note" | "move" | "time" | "shortRest" | "longRest" | "fight";

const channel = new EventTarget();

export function runPlayAction(action: PlayAction): void {
  channel.dispatchEvent(new Event(action));
}

/** Do `handler` when the action bar asks for `action` (the latest handler, without re-subscribing). */
export function usePlayAction(action: PlayAction, handler: () => void, enabled = true): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const run = () => latest.current();
    channel.addEventListener(action, run);
    return () => channel.removeEventListener(action, run);
  }, [action, enabled]);
}

/** Bring a panel into view and put the keyboard on the first match of the first selector that has one. */
export function focusIn(id: string, selectors: string | string[] = "input, select, textarea, button"): void {
  // After the render that shows it.
  window.setTimeout(() => {
    const panel = document.getElementById(id);
    panel?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    for (const selector of typeof selectors === "string" ? [selectors] : selectors) {
      const el = panel?.querySelector(selector) as HTMLElement | null;
      if (el) return el.focus();
    }
  }, 0);
}
