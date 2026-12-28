import { type ReactNode, createContext, useContext, useEffect, useMemo, useState } from "react";
import { type LibraryInfo, storage } from "./storage";

export type LibraryState =
  | { status: "loading" }
  | { status: "none" }
  | { status: "open"; library: LibraryInfo }
  | { status: "offline" };

interface LibraryContextValue {
  state: LibraryState;
  /** Call after opening/creating/closing a library through the storage adapter. */
  setLibrary: (library: LibraryInfo | null) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

/** Tracks the open library; refreshes when it is opened or closed (also from other windows). */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LibraryState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      storage
        .currentLibrary()
        .then((library) => {
          if (!cancelled) setState(library ? { status: "open", library } : { status: "none" });
        })
        .catch(() => {
          if (!cancelled) setState({ status: "offline" });
        });
    void refresh();
    const unsubscribe = storage.subscribe((e) => {
      if (e.type === "library-opened" || e.type === "library-closed") void refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const value = useMemo<LibraryContextValue>(
    () => ({
      state,
      setLibrary: (library) => setState(library ? { status: "open", library } : { status: "none" }),
    }),
    [state],
  );
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used inside <LibraryProvider>");
  return ctx;
}

/** Whether documents in the open library may be changed (not when it is read-only, §6.5). */
export function useCanEdit(): boolean {
  const { state } = useLibrary();
  return state.status === "open" && state.library.readOnly === null;
}

/** Whether the open library is a player view the DM published (§6.4): only what players may see. */
export function useIsPlayerView(): boolean {
  const { state } = useLibrary();
  return state.status === "open" && state.library.readOnly === "player_view";
}
