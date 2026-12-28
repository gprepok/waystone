import type { CampaignClock } from "@waystone/schema";
import { Badge, Button, Card, Select, TextField } from "@waystone/ui";
import type { CharacterSheet } from "@waystone/system-dnd5e-2024";
import { Clock, Coffee, Moon, Settings2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { focusIn, usePlayAction } from "./playActions";
import { hitDiceLeft, longRest, shortRest, spendHitDie, updateState } from "../../data/characterState";
import type { StoredCharacter } from "../../data/characters";
import { WEATHER, advance, clockOf, dayPart, timeOfDay, updateClock } from "../../data/clock";
import type { StoredCampaign } from "../../data/worlds";
import { useDice } from "../../dice/DiceTray";

/**
 * The world's clock and the party's rests (PLANNING.md Phase 3.6), at the top of Play's right
 * rail where the map will sit later. Time passing, the weather and rests are logged.
 */

type Log = (type: string, data: Record<string, unknown>) => void;
export interface Resting {
  character: StoredCharacter;
  sheet: CharacterSheet;
}

const signed = (n: number) => (n < 0 ? `- ${-n}` : `+ ${n}`);

export function WorldPanel({ campaign, party, editable, onLog, stream }: { campaign: StoredCampaign; party: Resting[]; editable: boolean; onLog: Log; stream: string }) {
  const { t } = useTranslation();
  const clock = clockOf(campaign);
  const { part, light } = dayPart(clock.minutes);
  const [setting, setSetting] = useState(false);
  const [resting, setResting] = useState<"short" | "long" | null>(null);

  /** Time passes; a rest logs itself instead. */
  const pass = (minutes: number, quietly = false) =>
    void updateClock(campaign, (c) => advance(c, minutes)).then((to) => {
      if (!quietly) onLog("time.advance", { from: clock, to, minutes });
    });

  usePlayAction("time", () => pass(60), editable);
  usePlayAction(
    "shortRest",
    () => {
      setResting("short");
      focusIn("world-rest");
    },
    editable,
  );
  usePlayAction(
    "longRest",
    () => {
      setResting("long");
      focusIn("world-rest");
    },
    editable,
  );

  return (
    <section id="world-panel" aria-labelledby="world-title">
      <Card className="grid gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="world-title" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
              {t("world.day", { day: clock.day })}
            </h2>
            <p className="font-mono text-3xl text-ink" aria-label={t("world.timeIs", { time: timeOfDay(clock.minutes) })}>
              {timeOfDay(clock.minutes)}
            </p>
          </div>
          {editable && (
            <Button size="sm" variant="ghost" aria-expanded={setting} onClick={() => setSetting((v) => !v)} aria-label={t("world.set")}>
              <Settings2 />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={light === "bright" ? "warning" : light === "dim" ? "arcane" : "neutral"}>{t(`world.parts.${part}`)}</Badge>
          <Badge>{t(`world.light.${light}`)}</Badge>
          {clock.weather && <Badge>{clock.weather}</Badge>}
        </div>
        {setting && (
          <SetClock
            clock={clock}
            onSet={(next) => {
              setSetting(false);
              void updateClock(campaign, (c) => ({ ...next, ...(c.weather ? { weather: c.weather } : {}) })).then((to) => onLog("time.set", { to }));
            }}
          />
        )}
        {editable && (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("world.pass")}>
              <Button size="sm" onClick={() => pass(10)}>
                <Clock />
                {t("world.plusMinutes", { count: 10 })}
              </Button>
              <Button size="sm" onClick={() => pass(60)}>
                {t("world.plusHours", { count: 1 })}
              </Button>
              <Button size="sm" onClick={() => pass(8 * 60)}>
                {t("world.plusHours", { count: 8 })}
              </Button>
            </div>
            <Select
              label={t("world.weather")}
              value={clock.weather ?? ""}
              onChange={(e) => {
                const weather = e.target.value;
                void updateClock(campaign, (c) => {
                  const { weather: _old, ...rest } = c;
                  return weather ? { ...rest, weather } : rest;
                }).then(() => onLog("weather", { weather: weather || null })); // logged once saved, in order with time passing
              }}
              options={[
                { value: "", label: t("world.noWeather") },
                ...(clock.weather && !WEATHER.includes(clock.weather) ? [clock.weather] : []).concat(WEATHER).map((w) => ({ value: w, label: w })),
              ]}
            />
            <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
              <Button size="sm" aria-expanded={resting === "short"} onClick={() => setResting(resting === "short" ? null : "short")}>
                <Coffee />
                {t("world.shortRest")}
              </Button>
              <Button size="sm" aria-expanded={resting === "long"} onClick={() => setResting(resting === "long" ? null : "long")}>
                <Moon />
                {t("world.longRest")}
              </Button>
            </div>
            {resting === "short" && (
              <div id="world-rest" className="contents">
              <ShortRest
                party={party}
                stream={stream}
                onLog={onLog}
                onFinish={() => {
                  for (const m of party) void updateState(m.character, shortRest);
                  pass(60, true);
                  onLog("rest.short", { characters: party.map((m) => m.character.data.id) });
                  setResting(null);
                }}
              />
              </div>
            )}
            {resting === "long" && (
              <div id="world-rest" className="grid gap-2 rounded-md bg-raised p-3 text-sm">
                <p className="text-muted">{t("world.longRestHint", { count: party.length })}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      for (const m of party) void updateState(m.character, longRest);
                      pass(8 * 60, true);
                      onLog("rest.long", { characters: party.map((m) => m.character.data.id) });
                      setResting(null);
                    }}
                  >
                    {t("world.rest")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setResting(null)}>
                    {t("common.cancel")}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </section>
  );
}

function SetClock({ clock, onSet }: { clock: CampaignClock; onSet: (c: CampaignClock) => void }) {
  const { t } = useTranslation();
  const [day, setDay] = useState(String(clock.day));
  const [time, setTime] = useState(timeOfDay(clock.minutes));
  const [h, m] = time.split(":").map(Number);
  const minutes = (h ?? 0) * 60 + (m ?? 0);
  const valid = Number.parseInt(day, 10) >= 1 && minutes >= 0 && minutes < 24 * 60;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (valid) onSet({ day: Number.parseInt(day, 10), minutes });
      }}
    >
      <TextField className="w-20" label={t("world.dayNumber")} type="number" min={1} value={day} onChange={(e) => setDay(e.target.value)} />
      <TextField className="w-28" label={t("world.time")} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      <Button size="sm" type="submit" disabled={!valid}>
        {t("world.setButton")}
      </Button>
    </form>
  );
}

/** Each character here can spend Hit Point Dice (rolled in the dice tray); then the hour passes. */
function ShortRest({ party, stream, onLog, onFinish }: { party: Resting[]; stream: string; onLog: Log; onFinish: () => void }) {
  const { t } = useTranslation();
  const dice = useDice();
  return (
    <div className="grid gap-2 rounded-md bg-raised p-3 text-sm">
      <p className="text-muted">{t("world.shortRestHint")}</p>
      {party.map(({ character, sheet }) => {
        const c = character.data;
        const con = sheet.abilities.con.modifier;
        const max = sheet.hitPoints.total;
        return (
          <div key={character.path} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-ink">{c.name}</span>
            {hitDiceLeft(c.state, sheet.hitDice).map(({ die, left }) => (
              <Button
                key={die}
                size="sm"
                disabled={!left}
                aria-label={t("world.spendHitDieOf", { name: c.name, die, left })}
                onClick={(e) => {
                  const roll = dice.roll(`1d${die} ${signed(con)}`, { label: t("world.hitDieLabel", { name: c.name }), characterId: c.id, stream, origin: e.currentTarget });
                  if (!roll) return;
                  const healed = Math.max(0, roll.total);
                  void updateState(character, (s) => spendHitDie(s, die, healed, max));
                  onLog("character.hitDie", { characterId: c.id, die, healed });
                }}
              >
                {t("world.spendHitDie", { die, left })}
              </Button>
            ))}
          </div>
        );
      })}
      <Button size="sm" variant="primary" className="justify-self-start" onClick={onFinish}>
        {t("world.finishShortRest")}
      </Button>
    </div>
  );
}
