import { Badge, Banner, Button, Card } from "@waystone/ui";
import { CircleAlert, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useTrash } from "../data/trash";
import { useCanEdit } from "../library";
import { StorageError, type TrashItem, storage } from "../storage";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader } from "./common";

type Notice = { tone: "info" | "danger"; text: string } | null;


const HOMEBREW_TRASH_KINDS: Record<string, "trash.kinds.class" | "trash.kinds.subclass" | "trash.kinds.species" | "trash.kinds.background" | "trash.kinds.feat" | "trash.kinds.spell" | "trash.kinds.item" | "trash.kinds.magicItem" | "trash.kinds.monster"> = {
  "dnd5e.class": "trash.kinds.class",
  "dnd5e.subclass": "trash.kinds.subclass",
  "dnd5e.species": "trash.kinds.species",
  "dnd5e.background": "trash.kinds.background",
  "dnd5e.feat": "trash.kinds.feat",
  "dnd5e.spell": "trash.kinds.spell",
  "dnd5e.item": "trash.kinds.item",
  "dnd5e.magic-item": "trash.kinds.magicItem",
  "dnd5e.monster": "trash.kinds.monster",
};

export function TrashPage() {
  const { t, i18n } = useTranslation();
  const canEdit = useCanEdit();
  const trash = useTrash();
  const [notice, setNotice] = useState<Notice>(null);
  const [purging, setPurging] = useState<TrashItem | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const nameOf = (item: TrashItem) => item.name || t("trash.unnamed");
  const kindOf = (item: TrashItem) =>
    item.documentKind === "world" || item.documentKind === "campaign" || item.documentKind === "player" || item.documentKind === "character" || item.documentKind === "npc" || item.documentKind === "location" || item.documentKind === "quest" || item.documentKind === "session" || item.documentKind === "encounter" || item.documentKind === "map" || item.documentKind === "asset" || item.documentKind === "faction" || item.documentKind === "lore"
      ? t(`trash.kinds.${item.documentKind}`)
      : item.documentKind && item.documentKind in HOMEBREW_TRASH_KINDS
        ? t(HOMEBREW_TRASH_KINDS[item.documentKind]!)
        : t("trash.kinds.other");

  const restore = async (item: TrashItem) => {
    setBusy(item.id);
    setNotice(null);
    try {
      await storage.restoreTrashItem(item.id);
      setNotice({ tone: "info", text: t("trash.restored", { name: nameOf(item) }) });
    } catch (err) {
      setNotice({
        tone: "danger",
        text:
          err instanceof StorageError && err.code === "restore_conflict"
            ? t("trash.restoreConflict", { name: nameOf(item) })
            : `${t("trash.failed")}: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setBusy(null);
      trash.refresh();
    }
  };

  const items = trash.status === "ready" ? trash.items : [];

  return (
    <section className="grid gap-6">
      <PageHeader
        title={t("trash.title")}
        subtitle={t("trash.intro")}
        actions={
          canEdit &&
          items.length > 0 && (
            <Button variant="danger" onClick={() => setEmptying(true)}>
              <Trash2 />
              {t("trash.emptyAll")}
            </Button>
          )
        }
      />
      {notice && (
        <Banner
          tone={notice.tone}
          icon={notice.tone === "info" ? <Undo2 /> : <CircleAlert />}
          title={notice.text}
        />
      )}
      {trash.status === "loading" && <CardGridSkeleton count={2} />}
      {trash.status === "error" && <LoadError error={trash.error} />}
      {trash.status === "ready" && items.length === 0 && (
        <EmptyState icon={<Trash2 />} title={t("trash.empty.title")} body={t("trash.empty.body")} />
      )}
      {items.length > 0 && (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-wrap items-center gap-4">
                <div className="grid min-w-0 flex-1 gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-xl break-words text-ink">{nameOf(item)}</span>
                    <Badge>{kindOf(item)}</Badge>
                  </div>
                  <p className="text-sm text-faint">
                    {t("trash.deletedAt", {
                      date: new Date(item.deletedAt).toLocaleString(i18n.language, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    })}
                    {item.documentCount > 1 && ` · ${t("trash.documentCount", { count: item.documentCount })}`}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => setPurging(item)} disabled={busy !== null}>
                      {t("trash.purge")}
                    </Button>
                    <Button onClick={() => void restore(item)} disabled={busy !== null}>
                      <RotateCcw />
                      {t("trash.restore")}
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {purging && (
        <ConfirmDialog
          title={t("trash.purgeTitle", { name: nameOf(purging) })}
          body={t("trash.purgeBody")}
          confirmLabel={t("trash.purge")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await storage.purgeTrashItem(purging.id);
            setNotice(null);
            trash.refresh();
          }}
          onClose={() => setPurging(null)}
        />
      )}
      {emptying && (
        <ConfirmDialog
          title={t("trash.emptyTitle")}
          body={t("trash.emptyBody", { count: items.length })}
          confirmLabel={t("trash.emptyAll")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await storage.emptyTrash();
            setNotice(null);
            trash.refresh();
          }}
          onClose={() => setEmptying(false)}
        />
      )}
    </section>
  );
}
