import type { ValidationIssue } from "@waystone/schema";
import {
  type AssetInfo,
  type BaseDocument,
  type ChangeEvent,
  type ConflictCopy,
  type DocumentInfo,
  type ExpectedRev,
  type LibraryInfo,
  type LoggedEvent,
  type RecentLibrary,
  type Snapshot,
  type StorageAdapter,
  StorageError,
  type StorageErrorCode,
  type StoredDocument,
  type PublishResult,
  type TrashItem,
} from "./types";

/** Encode each segment but keep the slashes, matching the server's `{path:path}` routes. */
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** Storage adapter backed by the local Waystone (Python) server. */
export class HttpStorageAdapter implements StorageAdapter {
  constructor(
    private readonly baseUrl = "/api",
    private readonly createEventSource: (url: string) => EventSource = (url) =>
      new EventSource(url),
  ) {}

  private request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.send<T>(method, path, {
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private async send<T>(method: string, path: string, init: { headers?: Record<string, string>; body?: BodyInit }): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, { method, ...init });
    } catch (err) {
      throw new StorageError("network_error", `Cannot reach the Waystone server: ${String(err)}`);
    }
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as {
        error?: StorageErrorCode;
        message?: string;
        currentRev?: string | null;
        issues?: ValidationIssue[];
      };
      throw new StorageError(
        payload.error ?? "storage_error",
        payload.message ?? `HTTP ${res.status}`,
        res.status,
        payload.currentRev,
        payload.issues,
      );
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async currentLibrary() {
    const res = await this.request<{ open: boolean; library: LibraryInfo | null }>("GET", "/library");
    return res.library;
  }

  recentLibraries() {
    return this.request<RecentLibrary[]>("GET", "/library/recent");
  }

  openLibrary(path: string) {
    return this.request<LibraryInfo>("POST", "/library/open", { path });
  }

  createLibrary(path: string, name: string) {
    return this.request<LibraryInfo>("POST", "/library/create", { path, name });
  }

  closeLibrary() {
    return this.request<void>("POST", "/library/close");
  }

  upgradeLibrary() {
    return this.request<{ library: LibraryInfo; snapshot: Snapshot }>("POST", "/library/upgrade");
  }

  listSnapshots() {
    return this.request<{ folder: string; snapshots: Snapshot[] }>("GET", "/snapshots");
  }

  takeSnapshot() {
    return this.request<Snapshot>("POST", "/snapshots");
  }

  restoreSnapshot(id: string) {
    return this.request<{ library: LibraryInfo; before: Snapshot }>("POST", `/snapshots/${encodeURIComponent(id)}/restore`);
  }

  deleteSnapshot(id: string) {
    return this.request<void>("DELETE", `/snapshots/${encodeURIComponent(id)}`);
  }

  listDocuments(prefix = "") {
    const query = prefix ? `?${new URLSearchParams({ prefix })}` : "";
    return this.request<DocumentInfo[]>("GET", `/docs${query}`);
  }

  readDocument<T extends BaseDocument>(path: string) {
    return this.request<StoredDocument<T>>("GET", `/docs/${encodePath(path)}`);
  }

  async writeDocument(path: string, data: BaseDocument, expectedRev: ExpectedRev) {
    const res = await this.request<{ rev: string }>("PUT", `/docs/${encodePath(path)}`, {
      data,
      expectedRev,
    });
    return res.rev;
  }

  deleteDocument(path: string, expectedRev: ExpectedRev = "*") {
    const query = new URLSearchParams({ expectedRev: expectedRev ?? "*" });
    return this.request<void>("DELETE", `/docs/${encodePath(path)}?${query}`);
  }

  listConflicts() {
    return this.request<ConflictCopy[]>("GET", "/conflicts");
  }

  trashDocument(path: string, expectedRev: ExpectedRev, options: { folder?: boolean } = {}) {
    return this.request<TrashItem>("POST", "/trash", {
      document: path,
      expectedRev: expectedRev ?? "*",
      folder: options.folder ?? false,
    });
  }

  listTrash() {
    return this.request<TrashItem[]>("GET", "/trash");
  }

  restoreTrashItem(id: string) {
    return this.request<TrashItem>("POST", `/trash/${encodeURIComponent(id)}/restore`);
  }

  purgeTrashItem(id: string) {
    return this.request<void>("DELETE", `/trash/${encodeURIComponent(id)}`);
  }

  emptyTrash() {
    return this.request<void>("DELETE", "/trash");
  }

  async publishTarget() {
    return (await this.request<{ target: { folder: string; publishedAt: string } | null }>("GET", "/publish")).target;
  }

  publish(folder: string) {
    return this.request<PublishResult>("POST", "/publish", { folder });
  }

  appendEvent<D extends Record<string, unknown>>(stream: string, type: string, data?: D) {
    return this.request<LoggedEvent<D>>("POST", "/events", { stream, type, data: data ?? {} });
  }

  readEvents(stream: string, options: { after?: string; types?: string[]; limit?: number; last?: boolean } = {}) {
    const query = new URLSearchParams({ stream });
    if (options.after) query.set("after", options.after);
    if (options.limit) query.set("limit", String(options.limit));
    if (options.last) query.set("last", "true");
    for (const t of options.types ?? []) query.append("type", t);
    return this.request<LoggedEvent[]>("GET", `/events?${query}`);
  }

  uploadAsset(world: string, file: Blob) {
    return this.send<AssetInfo>("POST", `/assets?${new URLSearchParams({ world })}`, {
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    });
  }

  assetUrl(path: string, width?: number) {
    return `${this.baseUrl}/assets/${encodePath(path)}${width ? `?w=${Math.round(width)}` : ""}`;
  }

  trashAsset(path: string) {
    return this.request<void>("DELETE", `/assets/${encodePath(path)}`);
  }

  private source: EventSource | null = null;
  private readonly listeners = new Set<(event: ChangeEvent) => void>();

  subscribe(listener: (event: ChangeEvent) => void) {
    // One shared stream for all subscribers: browsers allow only ~6 connections per origin.
    this.listeners.add(listener);
    if (!this.source) {
      // EventSource reconnects automatically if the server restarts.
      this.source = this.createEventSource(`${this.baseUrl}/changes`);
      this.source.onmessage = (msg: MessageEvent<string>) => {
        let event: ChangeEvent;
        try {
          event = JSON.parse(msg.data) as ChangeEvent;
        } catch (err) {
          console.error("Bad change event", err);
          return;
        }
        for (const l of [...this.listeners]) l(event);
      };
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.source) {
        this.source.close();
        this.source = null;
      }
    };
  }
}
