import { useMemo } from "react";
import { usePlayers } from "../../data/players";
import type { StoredCampaign } from "../../data/worlds";

/** Name of one of the campaign's players by id. */
export function usePlayerNames(campaign: StoredCampaign): (playerId?: string) => string | undefined {
  const players = usePlayers(campaign);
  return useMemo(() => {
    const names = new Map(players.status === "ready" ? players.docs.map((p) => [p.data.id, p.data.name]) : []);
    return (id) => (id ? names.get(id) : undefined);
  }, [players]);
}
