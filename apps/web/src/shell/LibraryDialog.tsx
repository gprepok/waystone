import { Button, Dialog, TextField, playMoment } from "@waystone/ui";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLibrary } from "../library";
import { StorageError, storage } from "../storage";

/** Open an existing library folder, or create one. Opening replaces the library that is open. */
export function LibraryDialog({ mode, onClose, initialPath = "" }: { mode: "create" | "open"; onClose: () => void; initialPath?: string }) {
  const { t } = useTranslation();
  const { setLibrary } = useLibrary();
  const [path, setPath] = useState(initialPath);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const library =
        mode === "create"
          ? await storage.createLibrary(path.trim(), name.trim())
          : await storage.openLibrary(path.trim());
      if (mode === "create") playMoment("triumph", { origin: submitRef.current ?? undefined });
      setLibrary(library);
      onClose();
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(mode === "create" ? "libraryDialog.createTitle" : "libraryDialog.openTitle")}
      description={t(
        mode === "create" ? "libraryDialog.createDescription" : "libraryDialog.openDescription",
      )}
    >
      <form id="library-form" onSubmit={submit} className="grid gap-4">
        <TextField
          id="library-path"
          label={t("libraryDialog.path")}
          hint={t("libraryDialog.pathHint")}
          error={error ?? undefined}
          value={path}
          onChange={(e) => setPath(e.target.value)}
          required
          autoFocus
          spellCheck={false}
        />
        {mode === "create" && (
          <TextField
            id="library-name"
            label={t("libraryDialog.name")}
            placeholder={t("libraryDialog.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
          />
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("libraryDialog.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy}>
            {t(mode === "create" ? "libraryDialog.submitCreate" : "libraryDialog.submitOpen")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
