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
   * "upgrade_required" = older format, must be snapshotted and upgraded first.
   */
  readOnly: LibraryReadOnlyReason | null;
}

export type LibraryReadOnlyReason = "newer_format" | "upgrade_required";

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

export type ChangeEvent =
  | { type: "added" | "modified"; path: string; rev: string; conflictWith?: string }
  | { type: "deleted"; path: string }
  | { type: "library-opened"; id: string }
  | { type: "library-closed" };

export interface StorageAdapter {
  currentLibrary(): Promise<LibraryInfo | null>;
  recentLibraries(): Promise<RecentLibrary[]>;
  openLibrary(path: string): Promise<LibraryInfo>;
  createLibrary(path: string, name: string): Promise<LibraryInfo>;
  closeLibrary(): Promise<void>;

  listDocuments(prefix?: string): Promise<DocumentInfo[]>;
  readDocument<T extends BaseDocument>(path: string): Promise<StoredDocument<T>>;
  /** Resolves to the new revision; rejects with a `StorageError` code "revision_conflict" if stale. */
  writeDocument(path: string, data: BaseDocument, expectedRev: ExpectedRev): Promise<string>;
  deleteDocument(path: string, expectedRev?: ExpectedRev): Promise<void>;
  listConflicts(): Promise<ConflictCopy[]>;

  appendEvent<D extends Record<string, unknown>>(
    stream: string,
    type: string,
    data?: D,
  ): Promise<LoggedEvent<D>>;
  readEvents(
    stream: string,
    options?: { after?: string; types?: string[]; limit?: number },
  ): Promise<LoggedEvent[]>;

  /** Live notifications of changes on disk. Returns an unsubscribe function. */
  subscribe(listener: (event: ChangeEvent) => void): () => void;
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
