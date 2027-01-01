import type { QuestReward } from "@waystone/schema";
import { Button, Dialog, Select, TextField } from "@waystone/ui";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { createFoundLoot } from "../../data/encounters";
import { useLocations } from "../../data/locations";
import type { StoredSession } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";
import { RewardsEditor, rewardsValid, useItemNames } from "../quests/components";

type Log = (type: string, data: Record<string, unknown>) => void;

/**
 * Loot the party found that wasn't prepared (Play's Found loot): saved as an encounter already
 * found, at the party's place, so wrap-up offers it like any treasure and the campaign keeps a
 * record of what was found where.
 */
export function FoundLootDialog({
  session,
  campaign,
  here,
  onLog,
  onClose,
}: {
  session: StoredSession;
  campaign: StoredCampaign;
  here?: string;
  onLog: Log;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const names = useItemNames();
  const [where, setWhere] = useState(here ?? "");
  const [name, setName] = useState("");
  const [treasure, setTreasure] = useState<QuestReward[]>([]);
  const [xp, setXp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const places = locations.status === "ready" ? locations.docs : [];
  const placeName = places.find((l) => l.data.id === where)?.data.name;
  const fallback = placeName ? t("foundLoot.nameAt", { place: placeName }) : t("foundLoot.name");
  const amount = Math.max(0, Math.floor(Number(xp) || 0));
  const valid = treasure.length > 0 && rewardsValid(treasure);

  /** What they found, in words, for the log and the recap. */
  const what = () =>
    treasure
      .map((r) => {
        if (r.type === "item") return `${r.quantity > 1 ? `${r.quantity} × ` : ""}${names.get(r.item) ?? r.item}`;
        if (r.type === "coins") return `${r.amount} ${r.unit}`;
        if (r.type === "other") return r.text.trim();
        return "";
      })
      .filter(Boolean)
      .join(", ");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const found = await createFoundLoot(campaign, {
        name: name.trim() || fallback,
        ...(where ? { locationId: where } : {}),
        // Found in front of the players: nothing secret about it.
        treasure: treasure.map((r) => ({ ...r, visibility: "players" as const })),
        ...(amount ? { xp: amount } : {}),
        sessionId: session.data.id,
      });
      onLog("encounter.resolved", {
        encounterId: found.data.id,
        name: found.data.name,
        outcome: "found",
        what: what(),
        ...(where ? { locationId: where } : {}),
        ...(amount ? { xp: amount } : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t("foundLoot.title")} description={t("foundLoot.description")}>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("foundLoot.where")}
            value={where}
            onChange={(e) => setWhere(e.target.value)}
            options={[{ value: "", label: t("encounters.anywhere") }, ...places.map((l) => ({ value: l.data.id, label: l.data.id === here ? t("foundLoot.partyHere", { place: l.data.name }) : l.data.name }))]}
          />
          <TextField label={t("fields.name")} placeholder={fallback} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </div>
        <RewardsEditor rewards={treasure} onChange={setTreasure} legend={t("foundLoot.what")} hint={t("foundLoot.whatHint")} types={["item", "coins", "other"]} secrets={false} />
        <TextField className="w-40" label={t("foundLoot.xp")} type="number" min={0} max={1000000} value={xp} onChange={(e) => setXp(e.target.value)} />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !valid}>
            {t("foundLoot.save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
