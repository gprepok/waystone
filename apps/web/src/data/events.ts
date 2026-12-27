import { useEffect, useRef } from "react";
import { storage } from "../storage";

/**
 * Following a campaign's event log (rolls, level-ups): events this window logs are announced at
 * once; events logged elsewhere (another window, another device) arrive through the file watcher.
 */

const listeners = new Set<(stream: string) => void>();

/** Tell this window's readers of `stream` that an event was just logged there. */
export function announceEvent(stream: string): void {
  for (const listener of listeners) listener(stream);
}

/** Log an event and announce it. */
export async function logEvent(stream: string, type: string, data: Record<string, unknown>) {
  const event = await storage.appendEvent(stream, type, data);
  announceEvent(stream);
  return event;
}

/** Call `onChange` whenever `stream`'s log changes (here or elsewhere). */
export function useEventsChanged(stream: string | undefined, onChange: () => void): void {
  const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    if (!stream) return;
    const local = (s: string) => s === stream && callback.current();
    listeners.add(local);
    const unsubscribe = storage.subscribe((e) => {
      if ("path" in e && typeof e.path === "string" && e.path.startsWith(`${stream}/events/`)) callback.current();
    });
    return () => {
      listeners.delete(local);
      unsubscribe();
    };
  }, [stream]);
}
