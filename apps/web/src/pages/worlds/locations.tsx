import { Button } from "@waystone/ui";
import { MapPin, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { locationTree, useLocations } from "../../data/locations";
import type { StoredWorld } from "../../data/worlds";
import { CardGridSkeleton, EmptyState, LoadError, Section } from "../common";
import { CreateLocationDialog, LocationTree } from "../locations/components";

/** The world's places, as a tree. */
export function LocationsSection({ world, editable }: { world: StoredWorld; editable: boolean }) {
  const { t } = useTranslation();
  const locations = useLocations(world.data.id);
  const [creating, setCreating] = useState(false);
  return (
    <Section
      title={t("locations.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            {t("locations.new")}
          </Button>
        )
      }
    >
      {locations.status === "loading" && <CardGridSkeleton count={1} />}
      {locations.status === "error" && <LoadError error={locations.error} />}
      {locations.status === "ready" &&
        (locations.docs.length === 0 ? (
          <EmptyState icon={<MapPin />} title={t("locations.empty.title")} body={t("locations.empty.body")} />
        ) : (
          <LocationTree nodes={locationTree(locations.docs)} />
        ))}
      {creating && locations.status === "ready" && <CreateLocationDialog world={world} locations={locations.docs} onClose={() => setCreating(false)} />}
    </Section>
  );
}
