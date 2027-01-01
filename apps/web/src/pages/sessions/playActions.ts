import { useLayoutEffect, useRef } from "react";

/**
 * The action bar's reach into Play's panels (PLANNING.md Phase 3.11). Each panel keeps its own
 * actions (the clock passes time, the scene moves the party, the fight moves to the next turn);
 * the bar asks for one by name, and the panel that knows it does it.
 */

export type PlayAction =
  | "note"
  | "move"
  | "time"
  | "shortRest"
  | "longRest"
  | "fight"
  /** Record loot found in play (saved as an encounter). */
  | "foundLoot"
  /** Move the party to a place (its id): from the mini map (Phase 3b, M7). */
  | "moveTo"
  /** Start an encounter's fight (its id): from its pin on the mini map. */
  | "startEncounter";

const channel = new EventTarget();

/** Ask for `action`; `detail` says which (a place's or an encounter's id). */
export function runPlayAction(action: PlayAction, detail?: string): void {
  channel.dispatchEvent(new CustomEvent(action, { detail }));
}

/** Do `handler` when the action bar (or the mini map) asks for `action` (the latest handler, without re-subscribing). */
export function usePlayAction(action: PlayAction, handler: (detail?: string) => void, enabled = true): void {
  const latest = useRef(handler);
  latest.current = handler;
  // With the render that shows the panel, so a key pressed the moment it appears reaches it.
  useLayoutEffect(() => {
    if (!enabled) return;
    const run = (e: Event) => latest.current((e as CustomEvent<string | undefined>).detail);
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
