import { Banner, Button } from "@waystone/ui";
import { CircleAlert, GitMerge, RefreshCw, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Changes } from "../../data/merge";
import { saveChanges } from "../../data/save";
import { type BaseDocument, StorageError, type StoredDocument } from "../../storage";

type EditorState<T extends BaseDocument> =
  | { kind: "editing" }
  | { kind: "saving" }
  | { kind: "conflict"; latest: StoredDocument<T>; fields: string[] }
  | { kind: "deleted" }
  | { kind: "error"; message: string };

export interface DocumentEditorProps<T extends BaseDocument> {
  /** The document as currently known; updates live while the editor is open. */
  stored: StoredDocument<T>;
  /** The fields the user changed (see `diff`). */
  changes: Changes<T>;
  onClose: () => void;
  /** Human name of a document field, for the conflict message. */
  fieldLabel: (field: string) => string;
  /** Blocks saving, e.g. while a field is invalid. */
  invalid?: boolean;
  /** Called once the changes are saved, just before `onClose` (which a cancel calls alone). */
  onSaved?: () => void;
  children: ReactNode;
}

/**
 * Form frame for editing a stored document: saves only the changed fields on top of the version
 * the user started from, and handles edits made elsewhere meanwhile (PLANNING.md §6.5 rules 6, 7).
 */
export function DocumentEditor<T extends BaseDocument>({
  stored,
  changes,
  onClose,
  fieldLabel,
  invalid,
  onSaved,
  children,
}: DocumentEditorProps<T>) {
  const { t } = useTranslation();
  const [base] = useState(stored); // the version this edit started from
  const [state, setState] = useState<EditorState<T>>({ kind: "editing" });
  const dirty = Object.keys(changes).length > 0;

  const save = async (from: StoredDocument<T>) => {
    setState({ kind: "saving" });
    try {
      const result = await saveChanges(from, changes);
      if (result.status === "saved") {
        onSaved?.();
        onClose();
      }
      else if (result.status === "conflict") setState({ kind: "conflict", ...result });
      else setState({ kind: "deleted" });
    } catch (err) {
      const message =
        err instanceof StorageError
          ? [err.message, ...err.issues.map((i) => `${i.path || "/"} ${i.message}`)].join(" · ")
          : String(err);
      setState({ kind: "error", message });
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!dirty) onClose();
    else void save(base);
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      {state.kind === "editing" && stored.rev !== base.rev && (
        <Banner tone="info" icon={<RefreshCw />} title={t("editor.changedElsewhere.title")}>
          {t("editor.changedElsewhere.body")}
        </Banner>
      )}
      {state.kind === "conflict" && (
        <Banner
          tone="warning"
          icon={<GitMerge />}
          title={t("editor.conflict.title")}
          action={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => void save(state.latest)}>
                {t("editor.conflict.keepMine")}
              </Button>
              <Button size="sm" variant="ghost" onClick={onClose}>
                {t("editor.conflict.keepTheirs")}
              </Button>
            </div>
          }
        >
          {t("editor.conflict.body", { fields: state.fields.map(fieldLabel).join(", ") })}
        </Banner>
      )}
      {state.kind === "deleted" && (
        <Banner tone="danger" icon={<Trash2 />} title={t("editor.deleted.title")}>
          {t("editor.deleted.body")}
        </Banner>
      )}
      {state.kind === "error" && (
        <Banner tone="danger" icon={<CircleAlert />} title={t("editor.saveFailed")}>
          {state.message}
        </Banner>
      )}

      {children}

      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={invalid || state.kind === "saving" || state.kind === "deleted" || state.kind === "conflict"}
        >
          {state.kind === "saving" ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}
