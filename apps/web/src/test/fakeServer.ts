import { vi } from "vitest";
import type { LibraryInfo } from "../storage";

export const TEST_LIBRARY: LibraryInfo = {
  id: "01MAT744PTQMYV53X5KB9X7ASN",
  name: "Forgotten Shores",
  path: "C:/worlds",
  formatVersion: 1,
  supportedFormatVersion: 1,
  readOnly: null,
};

/**
 * An in-memory stand-in for the local server's storage API: documents with content revisions
 * and 412 conflicts, plus a change stream the test can push events into.
 */
export function fakeServer(library: LibraryInfo | null = TEST_LIBRARY) {
  const files = new Map<string, { rev: string; data: Record<string, unknown> }>();
  let revs = 0;
  const sources: { onmessage: ((m: MessageEvent) => void) | null }[] = [];

  const put = (path: string, data: Record<string, unknown>) => {
    const rev = `rev${++revs}`;
    files.set(path, { rev, data: structuredClone(data) });
    return rev;
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://test");
      const method = init?.method ?? "GET";
      const path = decodeURIComponent(url.pathname.replace(/^\/api\/docs\//, ""));
      if (url.pathname === "/api/health") return Response.json({ status: "ok", app: "waystone", version: "0.0.1" });
      if (url.pathname === "/api/library") return Response.json({ open: !!library, library });
      if (url.pathname === "/api/library/recent") return Response.json([]);
      if (url.pathname === "/api/docs" && method === "GET") {
        const prefix = url.searchParams.get("prefix") ?? "";
        return Response.json(
          [...files.keys()]
            .filter((p) => p.startsWith(prefix))
            .sort()
            .map((p) => ({ path: p, size: 1, modified: 0 })),
        );
      }
      if (url.pathname.startsWith("/api/docs/")) {
        const file = files.get(path);
        if (method === "GET") {
          if (!file) return Response.json({ error: "not_found", message: "not found" }, { status: 404 });
          return Response.json({ path, rev: file.rev, data: structuredClone(file.data), migrated: false, readOnly: false });
        }
        if (method === "PUT") {
          const body = JSON.parse(String(init?.body)) as { data: Record<string, unknown>; expectedRev: string | null };
          if (body.expectedRev !== "*" && body.expectedRev !== (file?.rev ?? null)) {
            return Response.json(
              { error: "revision_conflict", message: "changed on disk", currentRev: file?.rev ?? null },
              { status: 412 },
            );
          }
          return Response.json({ path, rev: put(path, body.data) });
        }
      }
      return new Response(null, { status: 404 });
    }),
  );
  vi.stubGlobal(
    "EventSource",
    class {
      onmessage: ((m: MessageEvent) => void) | null = null;
      constructor() {
        sources.push(this);
      }
      close() {}
    },
  );

  return {
    files,
    /** Write a file as if another device did it (and the watcher reported it). */
    externalWrite(path: string, data: Record<string, unknown>) {
      const existed = files.has(path);
      const rev = put(path, data);
      const event = { type: existed ? "modified" : "added", path, rev };
      for (const s of sources) s.onmessage?.(new MessageEvent("message", { data: JSON.stringify(event) }));
    },
    put,
  };
}
