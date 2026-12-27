import { Banner, Button, Dialog, TextField, playMoment } from "@waystone/ui";
import { CircleAlert, Send } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type PublishResult, StorageError, storage } from "../storage";

/** Publish the player view (PLANNING.md §6.4): only what players may see, into a separate folder. */
export function PublishDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [folder, setFolder] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  useEffect(() => {
    storage.publishTarget().then(
      (target) => {
        if (!target) return;
        setFolder((f) => f || target.folder);
        setLast(target.publishedAt);
      },
      () => {},
    );
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await storage.publish(folder.trim());
      setResult(r);
      setLast(r.publishedAt);
      playMoment("triumph", { origin: submitRef.current ?? undefined });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("publish.title")} description={t("publish.description")} className="w-[min(92vw,36rem)]">
      <form onSubmit={submit} className="grid gap-4">
        <ul className="grid list-disc gap-1 pl-5 text-sm text-muted">
          <li>{t("publish.rules.visible")}</li>
          <li>{t("publish.rules.parents")}</li>
          <li>{t("publish.rules.stripped")}</li>
          <li>{t("publish.rules.folder")}</li>
        </ul>
        <TextField
          label={t("publish.folder")}
          hint={last ? t("publish.lastPublished", { when: when(last) }) : t("publish.folderHint")}
          value={folder}
          onChange={(e) => {
            setFolder(e.target.value);
            setResult(null);
          }}
          required
          spellCheck={false}
          autoFocus
        />
        {error && <Banner tone="danger" icon={<CircleAlert />} title={t("publish.failed")}>{error}</Banner>}
        {result && (
          <Banner tone="info" icon={<Send />} title={t("publish.done", { when: when(result.publishedAt) })}>
            {t("publish.counts", { published: result.published, hidden: result.hidden, removed: result.removed })}
          </Banner>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {result ? t("publish.close") : t("common.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy || !folder.trim()}>
            <Send />
            {busy ? t("publish.publishing") : result ? t("publish.again") : t("publish.submit")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
