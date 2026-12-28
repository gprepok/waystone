import { type StoredLocation, ancestors } from "../../data/locations";
import { type StoredWorldMap, mapsOf } from "../../data/maps";
import { childGroups } from "./atlas";

/**
 * Where the party is on the maps (PLANNING.md Phase 3b, M7): the map Play's mini map shows, and
 * the party's token on it.
 *
 * The best map is the nearest one around the party's place on which that place (or the place they
 * are in, on the way out) is marked: by a pin that stands for it, or by its own map placed there.
 * A building's party shows on the city map at the building; a party in a city's tavern with no map
 * of its own shows at the tavern's pin, or else at the city. Failing that, the place's own map,
 * without a token.
 */

export interface PartyOnMap {
  map: StoredWorldMap;
  /** The token's place on the map (fractions), when the party's place is marked on it. */
  at?: { x: number; y: number };
  /** The place the token stands for: the party's, or the one they are in. */
  markedId?: string;
}

/** Where `locationId` is marked on `map`: its pin, or the middle of its placed map. */
export function markOn(map: StoredWorldMap, all: StoredWorldMap[], locationId: string): { x: number; y: number } | undefined {
  const pin = (map.data.pins ?? []).find((p) => p.link?.kind === "location" && p.link.id === locationId);
  if (pin) return { x: pin.x, y: pin.y };
  const group = childGroups(all, map).find((g) => g.locationId === locationId);
  return group ? { x: group.placement.x, y: group.placement.y } : undefined;
}

export function partyOnMap(all: StoredWorldMap[], locations: StoredLocation[], partyLocationId: string | undefined): PartyOnMap | undefined {
  const here = locations.find((l) => l.data.id === partyLocationId);
  if (!here) return undefined;
  // The party's place, then each place around it, nearest first.
  const chain = [here, ...ancestors(here, locations).reverse()];
  const worldMaps = mapsOf(all, undefined).filter((m) => m.data.worldId === here.data.worldId);
  const holders: StoredWorldMap[][] = [...chain.slice(1).map((l) => mapsOf(all, l.data.id)), worldMaps];
  for (const maps of holders) {
    for (const map of maps) {
      for (const marked of chain) {
        if (marked.data.id === map.data.locationId) break; // only places inside the map's own
        const at = markOn(map, all, marked.data.id);
        if (at) return { map, at, markedId: marked.data.id };
      }
    }
  }
  // Not marked anywhere: the nearest map of the party's place or one around it, without a token.
  for (const l of chain) {
    const own = mapsOf(all, l.data.id)[0];
    if (own) return { map: own };
  }
  return worldMaps[0] ? { map: worldMaps[0] } : undefined;
}
