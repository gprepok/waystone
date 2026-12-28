import { Badge, Banner, Button, Card } from "@waystone/ui";
import { ArchiveRestore, CircleAlert, DatabaseBackup, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLibrary } from "../library";
import { type Snapshot, storage } from "../storage";
import { ConfirmDialog } from "./common";
import { page } from "./reload";

/** Bytes for people: "840 KB", "12.4 MB". */
export function formatSize(bytes: number, locale?: string): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale)} KB`;
}

/**
 * The open library's snapshots (PLANNING.md §6.5 rule 3): taken before an upgrade or a restore,
 * or by hand; kept on this device, outside the synced library. Restoring one puts the library
 * back as it was, after taking a snapshot of it as it is.
 */
export function BackupsCard() {
  const { t, i18n } = useTranslation();
  const { state } = useLibrary();
  const [list, setList] = useState<{ folder: string; snapshots: Snapshot[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState<Snapshot | null>(null);
  const [deleting, setDeleting] = useState<Snapshot | null>(null);
  const libraryId = state.status === "open" ? state.library.id : null;
  const readOnly = state.status === "open" ? state.library.readOnly : null;

  const load = useCallback(() => {
    storage.listSnapshots().then(setList, (err: unknown) => setError((err as Error).message));
  }, []);
  useEffect(() => {
    if (libraryId) load();
  }, [libraryId, load]);
  if (!libraryId) return null;

  const backUp = async () => {
    setBusy(true);
    setError(null);
    try {
      await storage.takeSnapshot();
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const when = (s: Snapshot) => new Date(s.takenAt).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  // A newer Waystone's library isn't this one's to write; a player view is published again instead.
  const canRestore = readOnly !== "newer_format" && readOnly !== "player_view";

  return (
    <Card className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-xl text-muted">{t("backups.title")}</h2>
          <p className="max-w-prose text-sm text-muted">{t("backups.intro")}</p>
        </div>
        <Button onClick={() => void backUp()} disabled={busy}>
          <DatabaseBackup />
          {busy ? t("backups.backingUp") : t("backups.now")}
        </Button>
      </div>
      {error && <Banner tone="danger" icon={<CircleAlert />} title={error} />}
      {list && list.snapshots.length === 0 && <p className="text-sm text-faint">{t("backups.none")}</p>}
      {list && list.snapshots.length > 0 && (
        <ul aria-label={t("backups.list")} className="grid gap-2">
          {list.snapshots.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-raised px-3 py-2">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-ink">
                  {when(s)}
                  <Badge tone={s.reason === "manual" ? "neutral" : "arcane"}>{t(`backups.reasons.${s.reason}`)}</Badge>
                </span>
                <span className="text-xs text-faint">
                  {t("backups.details", { files: s.files, size: formatSize(s.size, i18n.language), format: s.formatVersion, app: s.appVersion })}
                </span>
              </div>
              {canRestore && (
                <Button size="sm" onClick={() => setRestoring(s)} aria-label={t("backups.restoreOne", { when: when(s) })}>
                  <ArchiveRestore />
                  {t("backups.restore")}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setDeleting(s)} aria-label={t("backups.deleteOne", { when: when(s) })}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {list && <p className="text-xs break-all text-faint">{t("backups.folder", { folder: list.folder })}</p>}

      {restoring && (
        <ConfirmDialog
          title={t("backups.restoreTitle", { when: when(restoring) })}
          body={t("backups.restoreBody")}
          confirmLabel={t("backups.restore")}
          busyLabel={t("backups.restoring")}
          onConfirm={async () => {
            await storage.restoreSnapshot(restoring.id);
            // Everything may have changed: start afresh from the files.
            page.reload();
          }}
          onClose={() => setRestoring(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t("backups.deleteTitle", { when: when(deleting) })}
          body={t("backups.deleteBody")}
          confirmLabel={t("common.delete")}
          onConfirm={async () => {
            await storage.deleteSnapshot(deleting.id);
            setDeleting(null);
            load();
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </Card>
  );
}
