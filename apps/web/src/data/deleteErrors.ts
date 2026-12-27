import type { TFunction } from "i18next";
import { StorageError } from "../storage";

/** A friendlier message for a delete that was refused because the document changed meanwhile. */
export function deleteErrorText(err: unknown, t: TFunction): string | undefined {
  return err instanceof StorageError && err.code === "revision_conflict" ? t("editor.changedBeforeDelete") : undefined;
}
