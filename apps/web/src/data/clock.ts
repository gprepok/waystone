import type { CampaignClock } from "@waystone/schema";
import type { StoredCampaign } from "./worlds";
import { saveChanges } from "./save";

/**
 * The campaign's in-game time (PLANNING.md Phase 3.6): a day number and minutes into the day, so
 * a calendar can name days later without rewriting anything; plus the weather.
 */

/** A campaign that hasn't set its clock starts on day 1, in the morning. */
export const START_CLOCK: CampaignClock = { day: 1, minutes: 8 * 60 };
export const DAY = 24 * 60;

export const clockOf = (campaign: StoredCampaign): CampaignClock => campaign.data.clock ?? START_CLOCK;

export function advance(clock: CampaignClock, minutes: number): CampaignClock {
  const total = (clock.day - 1) * DAY + clock.minutes + Math.max(0, minutes);
  return { ...clock, day: Math.floor(total / DAY) + 1, minutes: total % DAY };
}

/** "21:40". */
export const timeOfDay = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export type DayPart = "dawn" | "day" | "dusk" | "night";

/** The part of the day, and the light outdoors without other light (bright, dim, darkness). */
export function dayPart(minutes: number): { part: DayPart; light: "bright" | "dim" | "dark" } {
  const hour = Math.floor(minutes / 60);
  if (hour >= 5 && hour < 7) return { part: "dawn", light: "dim" };
  if (hour >= 7 && hour < 18) return { part: "day", light: "bright" };
  if (hour >= 18 && hour < 20) return { part: "dusk", light: "dim" };
  return { part: "night", light: "dark" };
}

export const WEATHER = ["Clear", "Overcast", "Fog", "Light rain", "Heavy rain", "Thunderstorm", "Snow", "Strong wind", "Scorching heat", "Bitter cold"];

/**
 * Change the clock from its latest saved value: quick clicks (or a change on another device)
 * each count, instead of the second one being lost.
 */
export async function updateClock(campaign: StoredCampaign, update: (clock: CampaignClock) => CampaignClock): Promise<CampaignClock> {
  const next = update(clockOf(campaign));
  const result = await saveChanges(campaign, { clock: next });
  if (result.status === "conflict") {
    const latest = result.latest as StoredCampaign;
    const again = update(clockOf(latest));
    await saveChanges(latest, { clock: again });
    return again;
  }
  return next;
}
