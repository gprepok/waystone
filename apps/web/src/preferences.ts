import { type EffectsLevel, setEffectsLevel } from "@waystone/ui";
import { useSyncExternalStore } from "react";

/** Per-device UI preferences (not part of any library). */
export interface Preferences {
  density: "comfortable" | "compact";
  /** null = follow the OS reduced-motion setting. */
  effects: EffectsLevel | null;
}

const KEY = "waystone.preferences";
const DEFAULTS: Preferences = { density: "comfortable", effects: null };

function load(): Preferences {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Preferences>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let current = load();
const listeners = new Set<() => void>();

function apply(prefs: Preferences): void {
  document.documentElement.dataset.density = prefs.density;
  setEffectsLevel(prefs.effects);
}
apply(current);

export function updatePreferences(patch: Partial<Preferences>): void {
  current = { ...current, ...patch };
  apply(current);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // storage unavailable (private window); the preference still applies for this session
  }
  for (const l of listeners) l();
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}
