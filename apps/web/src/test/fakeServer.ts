import { vi } from "vitest";
import { newId } from "../data/ids";
import type { LibraryInfo } from "../storage";
import { packInfo, srdEntries, srdKinds } from "./srdPack";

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
export function fakeServer(opened: LibraryInfo | null = TEST_LIBRARY) {
  let library = opened;
  const files = new Map<string, { rev: string; data: Record<string, unknown> }>();
  let revs = 0;
  const sources: { onmessage: ((m: MessageEvent) => void) | null }[] = [];
  const trash = new Map<string, { item: Record<string, unknown>; files: Map<string, { rev: string; data: Record<string, unknown> }> }>();
  let trashIds = 0;
  const published: string[] = [];
  /** Snapshots (backups) of the library, newest first. */
  const snapshots: Record<string, unknown>[] = [];
  let snapshotIds = 0;
  const snapshot = (reason: string) => {
    const s = {
      id: `2026122812000${snapshotIds++}000Z-${reason}.zip`,
      libraryId: library?.id,
      libraryName: library?.name,
      reason,
      takenAt: new Date(Date.UTC(2026, 11, 28, 12, 0, snapshotIds)).toISOString(),
      formatVersion: library?.formatVersion,
      appVersion: "0.0.1",
      files: files.size,
      size: 2048 * (files.size + 1),
    };
    snapshots.unshift(s);
    return s;
  };
  const events: { stream: string; type: string; data: Record<string, unknown> }[] = [];
  /** Each event's id (a ULID, sorting by time) and time, beside `events` so tests can compare those plainly. */
  const eventMeta: { id: string; ts: string }[] = [];
  let lastEventTime = 0;
  const emit = (event: Record<string, unknown>) => {
    for (const s of sources) s.onmessage?.(new MessageEvent("message", { data: JSON.stringify(event) }));
  };

  const record = (event: (typeof events)[number]) => {
    const now = Date.now();
    // Ids sort by time, as the server's do (a later event gets a later id even in the same millisecond).
    const meta = { id: newId(Math.max(now, lastEventTime + 1)), ts: new Date(Math.max(now, lastEventTime + 1)).toISOString() };
    lastEventTime = Math.max(now, lastEventTime + 1);
    events.push(event);
    eventMeta.push(meta);
    return { ...meta, schemaVersion: 1, ...event };
  };

  /** Pictures (PLANNING.md Phase 3b, M1), by path. The fake can't decode them: each is 1200 × 800. */
  const assets = new Map<string, { size: number; type: string }>();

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
      // The real SRD pack, as /api/packs serves it.
      if (url.pathname === "/api/packs")
        return Response.json([{ ...packInfo, kinds: Object.fromEntries(srdKinds.map((k) => [k, srdEntries(k).length])) }]);
      if (url.pathname === "/api/packs/srd-5.2/index")
        return Response.json(srdKinds.flatMap((kind) => srdEntries(kind).map((e) => ({ key: e.key, kind, name: e.name }))));
      const kindMatch = /^\/api\/packs\/srd-5\.2\/kinds\/([a-z-]+)$/.exec(url.pathname);
      if (kindMatch) return Response.json(srdEntries(kindMatch[1] ?? ""));
      if (url.pathname === "/api/docs" && method === "GET") {
        const prefix = url.searchParams.get("prefix") ?? "";
        return Response.json(
          [...files.keys()]
            .filter((p) => p.startsWith(prefix))
            .sort()
            .map((p) => ({ path: p, size: 1, modified: 0 })),
        );
      }
      if (url.pathname === "/api/library/upgrade" && method === "POST") {
        if (library?.readOnly !== "upgrade_required") {
          return Response.json({ error: "upgrade_refused", message: "This library doesn't need upgrading" }, { status: 409 });
        }
        const s = snapshot("before-upgrade");
        library = { ...library, readOnly: null, formatVersion: library.supportedFormatVersion };
        return Response.json({ library, snapshot: s });
      }
      if (url.pathname === "/api/snapshots" && method === "GET") return Response.json({ folder: "C:/Users/dm/AppData/Local/Waystone/snapshots", snapshots });
      if (url.pathname === "/api/snapshots" && method === "POST") return Response.json(snapshot("manual"), { status: 201 });
      const snapshotMatch = /^\/api\/snapshots\/([^/]+?)(\/restore)?$/.exec(url.pathname);
      if (snapshotMatch) {
        const at = snapshots.findIndex((s) => s.id === decodeURIComponent(snapshotMatch[1]!));
        if (at < 0) return Response.json({ error: "not_found", message: "no such snapshot" }, { status: 404 });
        if (method === "DELETE") {
          snapshots.splice(at, 1);
          return new Response(null, { status: 204 });
        }
        return Response.json({ library, before: snapshot("before-restore") });
      }
      if (url.pathname === "/api/publish" && method === "GET") {
        const folder = published.at(-1);
        return Response.json({ target: folder ? { folder, publishedAt: "2026-12-27T12:00:00Z" } : null });
      }
      if (url.pathname === "/api/publish" && method === "POST") {
        const { folder } = JSON.parse(String(init?.body)) as { folder: string };
        if (library && folder.startsWith(library.path)) {
          return Response.json({ error: "publish_refused", message: "The player view must be a separate folder, outside the library" }, { status: 409 });
        }
        published.push(folder);
        return Response.json({ folder, publishedAt: "2026-12-27T12:00:00Z", published: 3, removed: 0, hidden: 2 });
      }
      if (url.pathname === "/api/events" && method === "GET") {
        const stream = url.searchParams.get("stream");
        const types = url.searchParams.getAll("type");
        const after = url.searchParams.get("after");
        const limit = Number(url.searchParams.get("limit") ?? 1000);
        const found = events
          .map((e, i) => ({ ...eventMeta[i]!, schemaVersion: 1, ...e }))
          .filter((e) => e.stream === stream && (!types.length || types.includes(e.type)) && (!after || e.id > after));
        return Response.json(url.searchParams.get("last") === "true" ? found.slice(-limit) : found.slice(0, limit));
      }
      if (url.pathname === "/api/events" && method === "POST") {
        const event = JSON.parse(String(init?.body)) as (typeof events)[number];
        return Response.json(record(event), { status: 201 });
      }
      if (url.pathname === "/api/assets" && method === "POST") {
        const world = url.searchParams.get("world") ?? "";
        if (![...files.keys()].includes(`${world}/world.json`)) return Response.json({ error: "not_found", message: "no such world" }, { status: 404 });
        const body = init?.body as Blob;
        const type = body.type || "application/octet-stream";
        if (!["image/png", "image/jpeg", "image/webp"].includes(type)) {
          return Response.json({ error: "invalid_document", message: "Pictures must be PNG, JPEG or WebP" }, { status: 422 });
        }
        const ext = type === "image/jpeg" ? "jpg" : type.slice(6);
        const assetPath = `${world}/assets/${newId()}.${ext}`;
        assets.set(assetPath, { size: body.size, type });
        return Response.json({ path: assetPath, width: 1200, height: 800, size: body.size, contentType: type }, { status: 201 });
      }
      if (url.pathname.startsWith("/api/assets/")) {
        const assetPath = decodeURIComponent(url.pathname.slice("/api/assets/".length));
        const asset = assets.get(assetPath);
        if (!asset) return Response.json({ error: "not_found", message: "not found" }, { status: 404 });
        if (method === "DELETE") {
          assets.delete(assetPath);
          const item = { id: `T${++trashIds}`, deletedAt: "2026-12-28T12:00:00.000Z", path: assetPath, isFolder: false, document: assetPath, documentKind: "asset", name: null, documentCount: 1 };
          trash.set(item.id, { item, files: new Map() });
          emit({ type: "trash-changed" });
          return new Response(null, { status: 204 });
        }
        return new Response(new Blob([new Uint8Array(asset.size)], { type: asset.type }));
      }
      if (url.pathname === "/api/trash" && method === "GET") {
        return Response.json([...trash.values()].map((t) => t.item).reverse());
      }
      if (url.pathname === "/api/trash" && method === "DELETE") {
        trash.clear();
        emit({ type: "trash-changed" });
        return new Response(null, { status: 204 });
      }
      if (url.pathname === "/api/trash" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { document: string; expectedRev: string; folder: boolean };
        const doc = files.get(body.document);
        if (!doc) return Response.json({ error: "not_found", message: "not found" }, { status: 404 });
        if (body.expectedRev !== "*" && body.expectedRev !== doc.rev) {
          return Response.json({ error: "revision_conflict", message: "changed", currentRev: doc.rev }, { status: 412 });
        }
        const target = body.folder ? body.document.slice(0, body.document.lastIndexOf("/")) : body.document;
        const moved = new Map([...files].filter(([p]) => p === target || p.startsWith(`${target}/`)));
        const item = {
          id: `T${++trashIds}`,
          deletedAt: "2026-12-27T12:00:00.000Z",
          path: target,
          isFolder: body.folder,
          document: body.document,
          documentKind: doc.data.kind,
          name: doc.data.name,
          documentCount: moved.size,
        };
        trash.set(item.id, { item, files: moved });
        for (const p of moved.keys()) {
          files.delete(p);
          emit({ type: "deleted", path: p });
        }
        emit({ type: "trash-changed" });
        return Response.json(item, { status: 201 });
      }
      const trashMatch = /^\/api\/trash\/([^/]+)(\/restore)?$/.exec(url.pathname);
      if (trashMatch) {
        const entry = trash.get(trashMatch[1] ?? "");
        if (!entry) return Response.json({ error: "not_found", message: "not found" }, { status: 404 });
        trash.delete(entry.item.id as string);
        if (trashMatch[2]) {
          for (const [p, file] of entry.files) {
            files.set(p, file);
            emit({ type: "added", path: p, rev: file.rev });
          }
        }
        emit({ type: "trash-changed" });
        return trashMatch[2] ? Response.json(entry.item) : new Response(null, { status: 204 });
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
    trash,
    published,
    snapshots,
    events,
    assets,
    /** Log an event as if play had: e.g. a fight that ended, before Wrap-up reads the log. */
    log(stream: string, type: string, data: Record<string, unknown>) {
      record({ stream, type, data });
    },
    /** Write a file as if another device did it (and the watcher reported it). */
    externalWrite(path: string, data: Record<string, unknown>) {
      const existed = files.has(path);
      const rev = put(path, data);
      emit({ type: existed ? "modified" : "added", path, rev });
    },
    put,
  };
}
