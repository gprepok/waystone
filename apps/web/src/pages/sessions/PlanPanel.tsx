import { Badge, Card, Checkbox } from "@waystone/ui";
import { useTranslation } from "react-i18next";
import { useEncounters } from "../../data/encounters";
import { useLocations } from "../../data/locations";
import { type StoredSession, updateList } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";

type Log = (type: string, data: Record<string, unknown>) => void;

/** The scenes planned in Prepare (PLANNING.md Phase 3.9), ticked off as they're played. */
export function PlanPanel({ session, campaign, editable, onLog }: { session: StoredSession; campaign: StoredCampaign; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const encounters = useEncounters(campaign.data.id);
  const scenes = session.data.scenes ?? [];
  if (scenes.length === 0) return null;
  const placeName = (id?: string) => (locations.status === "ready" ? locations.docs.find((l) => l.data.id === id)?.data.name : undefined);
  const encounterName = (id?: string) => (encounters.status === "ready" ? encounters.docs.find((e) => e.data.id === id)?.data.name : undefined);
  return (
    <section aria-labelledby="play-plan">
      <Card className="grid gap-2">
        <h2 id="play-plan" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
          {t("prepare.plan", { done: scenes.filter((s) => s.done).length, count: scenes.length })}
        </h2>
        <ul className="grid gap-1.5">
          {scenes.map((scene, i) => (
            <li key={scene.id} className="flex flex-wrap items-center gap-2 rounded-md bg-raised px-3 py-1.5 text-sm">
              <Checkbox
                className="min-w-0 flex-1"
                label={
                  <span className={scene.done ? "text-muted line-through" : "text-ink"}>
                    <span className="text-faint">{i + 1}</span> {scene.title}
                  </span>
                }
                checked={Boolean(scene.done)}
                disabled={!editable}
                onChange={(e) => {
                  const done = e.target.checked;
                  void updateList(session, "scenes", (list) =>
                    list.map((s) => {
                      if (s.id !== scene.id) return s;
                      const { done: _, ...rest } = s;
                      return done ? { ...rest, done } : rest;
                    }),
                  );
                  if (done) onLog("scene.played", { sceneId: scene.id, title: scene.title });
                }}
              />
              {placeName(scene.locationId) && <span className="text-muted">{placeName(scene.locationId)}</span>}
              {encounterName(scene.encounterId) && <Badge tone="warning">{encounterName(scene.encounterId)}</Badge>}
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
