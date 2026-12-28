import type { ValidationIssue } from "@waystone/schema";

/**
 * Storage adapter contract. The UI talks to storage only through this interface, so the
 * backend can be swapped (local Python server today; desktop shell or LAN host later).
 * See docs/PLANNING.md §5.2 and §6.
 */

export interface BaseDocument {
  kind: string;
  schemaVersion: number;
  [key: string]: unknown;
}

export interface LibraryInfo {
  id: string;
  name: string;
  path: string;
  /** Library-wide data format (PLANNING.md §6.5). */
  formatVersion: number;
  /** The format this app version writes. */
  supportedFormatVersion: number;
  /**
   * Why the whole library can't be modified, or null if it can:
   * "newer_format" = saved by a newer Waystone, update the app;
   * "upgrade_required" = older format, must be snapshotted and upgraded first;
   * "player_view" = a player view published by the DM (PLANNING.md §6.4).
   */
  readOnly: LibraryReadOnlyReason | null;
  /** Set when this library is a published player view. */
  playerView?: { sourceId: string; publishedAt: string } | null;
}

export type LibraryReadOnlyReason = "newer_format" | "upgrade_required" | "player_view";

export interface PublishResult {
  folder: string;
  publishedAt: string;
  /** Documents in the player view. */
  published: number;
  /** Documents taken out since the last publish. */
  removed: number;
  /** Documents left out because they, or a parent, are DM-only. */
  hidden: number;
}

/** A full backup of a library, kept on this device (PLANNING.md §6.5 rule 3). */
export interface Snapshot {
  /** Its file name. */
  id: string;
  libraryId: string;
  libraryName: string;
  reason: "before-upgrade" | "before-restore" | "manual";
  takenAt: string;
  /** The library's format when it was taken. */
  formatVersion: number;
  /** The Waystone that took it. */
  appVersion: string;
  files: number;
  /** Of the zip, in bytes. */
  size: number;
}

export interface RecentLibrary {
  path: string;
  name: string;
}

export interface DocumentInfo {
  path: string;
  size: number;
  /** Seconds since the epoch. */
  modified: number;
}

export interface StoredDocument<T extends BaseDocument = BaseDocument> {
  path: string;
  rev: string;
  data: T;
  /** Upgraded from an older format in memory; the next save persists the new format. */
  migrated: boolean;
  /** Saved by a newer Waystone version; saving is refused to avoid losing data. */
  readOnly: boolean;
}

/** `null` = create (must not exist yet); `"*"` = overwrite whatever is on disk. */
export type ExpectedRev = string | null | "*";

export interface ConflictCopy {
  path: string;
  original: string;
}

export interface LoggedEvent<D = Record<string, unknown>> {
  id: string;
  ts: string;
  type: string;
  schemaVersion: number;
  data: D;
}

/** A picture stored in the library (PLANNING.md Phase 3b, M1). */
export interface AssetInfo {
  /** `worlds/<world>/assets/<id>.<ext>`: what documents refer to it by. */
  path: string;
  width: number;
  height: number;
  /** Bytes. */
  size: number;
  contentType: string;
}

/** Something deleted: a document, or a folder (a world or campaign with everything in it). */
export interface TrashItem {
  id: string;
  /** ISO timestamp. */
  deletedAt: string;
  /** Where it was: the document, or the folder for `isFolder` items. */
  path: string;
  isFolder: boolean;
  /** The document the user deleted (e.g. the world.json of a deleted world). */
  document: string;
  documentKind: string | null;
  name: string | null;
  /** Documents inside, including `document`. */
  documentCount: number;
}

export type ChangeEvent =
  | { type: "added" | "modified"; path: string; rev: string; conflictWith?: string }
  | { type: "deleted"; path: string }
  | { type: "library-opened"; id: string }
  | { type: "library-closed" }
  /** Something was deleted, restored or purged (here or on another device). */
  | { type: "trash-changed" };

export interface StorageAdapter {
  currentLibrary(): Promise<LibraryInfo | null>;
  recentLibraries(): Promise<RecentLibrary[]>;
  openLibrary(path: string): Promise<LibraryInfo>;
  createLibrary(path: string, name: string): Promise<LibraryInfo>;
  closeLibrary(): Promise<void>;
  /** Back up the open older-format library, then upgrade it (it opens again, editable). */
  upgradeLibrary(): Promise<{ library: LibraryInfo; snapshot: Snapshot }>;

  /** The open library's snapshots, newest first, and the folder they're kept in. */
  listSnapshots(): Promise<{ folder: string; snapshots: Snapshot[] }>;
  takeSnapshot(): Promise<Snapshot>;
  /** Put the library back as it was; `before` is the snapshot taken of it just before. */
  restoreSnapshot(id: string): Promise<{ library: LibraryInfo; before: Snapshot }>;
  deleteSnapshot(id: string): Promise<void>;

  listDocuments(prefix?: string): Promise<DocumentInfo[]>;
  readDocument<T extends BaseDocument>(path: string): Promise<StoredDocument<T>>;
  /** Resolves to the new revision; rejects with a `StorageError` code "revision_conflict" if stale. */
  writeDocument(path: string, data: BaseDocument, expectedRev: ExpectedRev): Promise<string>;
  deleteDocument(path: string, expectedRev?: ExpectedRev): Promise<void>;
  listConflicts(): Promise<ConflictCopy[]>;

  /**
   * Move a document to the trash; with `folder`, the folder that contains it (a world or
   * campaign with everything in it). `expectedRev` guards against deleting unseen changes.
   */
  trashDocument(path: string, expectedRev: ExpectedRev, options?: { folder?: boolean }): Promise<TrashItem>;
  listTrash(): Promise<TrashItem[]>;
  /** Rejects with "restore_conflict" if something new now exists at the original place. */
  restoreTrashItem(id: string): Promise<TrashItem>;
  /** Delete one trashed item for good. */
  purgeTrashItem(id: string): Promise<void>;
  /** Delete everything in the trash for good. */
  emptyTrash(): Promise<void>;

  /** Where this device last published the open library's player view. */
  publishTarget(): Promise<{ folder: string; publishedAt: string } | null>;
  /** Publish what players may see into `folder` (an empty folder or an earlier player view). */
  publish(folder: string): Promise<PublishResult>;

  appendEvent<D extends Record<string, unknown>>(
    stream: string,
    type: string,
    data?: D,
  ): Promise<LoggedEvent<D>>;
  readEvents(
    stream: string,
    /** `last`: the newest `limit` events (still oldest first) rather than the oldest. */
    options?: { after?: string; types?: string[]; limit?: number; last?: boolean },
  ): Promise<LoggedEvent[]>;

  /** Live notifications of changes on disk. Returns an unsubscribe function. */
  subscribe(listener: (event: ChangeEvent) => void): () => void;

  /** Store a PNG, JPEG or WebP picture in a world (its folder, `worlds/<world>`). */
  uploadAsset(world: string, file: Blob): Promise<AssetInfo>;
  /** Where to load a picture from; `width`: the width it's shown at, for a smaller copy. */
  assetUrl(path: string, width?: number): string;
  /** Move a picture to the trash. */
  trashAsset(path: string): Promise<void>;
}

export type StorageErrorCode =
  | "invalid_path"
  | "not_found"
  | "revision_conflict"
  | "invalid_document"
  | "newer_schema"
  | "no_library_open"
  | "library_read_only"
  | "invalid_library"
  | "restore_conflict"
  | "publish_refused"
  | "snapshot_failed"
  | "upgrade_refused"
  | "storage_error"
  | "network_error";

export class StorageError extends Error {
  constructor(
    readonly code: StorageErrorCode,
    message: string,
    readonly status?: number,
    /** For "revision_conflict": the revision currently on disk (null if it was deleted). */
    readonly currentRev?: string | null,
    /** For "invalid_document": what is wrong, per field (JSON Pointer paths). */
    readonly issues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = "StorageError";
  }
}
