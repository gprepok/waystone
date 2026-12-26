import { HttpStorageAdapter } from "./http";
import type { StorageAdapter } from "./types";

export * from "./types";
export { HttpStorageAdapter } from "./http";

/** The app-wide storage adapter. */
export const storage: StorageAdapter = new HttpStorageAdapter();
