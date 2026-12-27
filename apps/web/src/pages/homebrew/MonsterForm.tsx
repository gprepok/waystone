import { Checkbox, Select, TextField } from "@waystone/ui";
import { ABILITIES, type Ability, SKILLS } from "@waystone/system-dnd5e-2024";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Monster, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { CheckboxGroup, EntriesEditor, FieldGroup, type NamedEntry, cleanEntries, editableEntries, int } from "./parts";
import {
  CHALLENGE,
  MONSTER_SIZES,
  type MonsterSize,
  SENSES,
  SPEED_KINDS,
  type Sense,
  challenge,
  hitPoints,
  initiative,
  meta,
  modifier,
  senseRanges,
  senses,
  signed,
  skills,
  speed,
} from "./texts";

const DIE_SIZES = [4, 6, 8, 10, 12, 20];
const SKILL_NAMES = SKILLS.map((s) => s.name);

interface Draft {
  name: string;
  group: string;
  sizes: MonsterSize[];
  type: string;
  alignment: string;
  ac: string;
  acNote: string;
  hitDice: string;
  hitDie: string;
  speeds: Record<"walk" | (typeof SPEED_KINDS)[number], string>;
  hover: boolean;
  scores: Record<Ability, string>;
  saves: Ability[];
  skills: string[];
  expertise: string[];
  senses: Record<Sense, string>;
  resistances: string;
  vulnerabilities: string;
  immunities: string;
  gear: string;
  languages: string;
  cr: string;
  traits: NamedEntry[];
  actions: NamedEntry[];
  bonusActions: NamedEntry[];
  reactions: NamedEntry[];
  legendaryUses: string;
  legendaryActions: NamedEntry[];
  players: boolean;
}

export function monsterDraft(m: Monster): Draft {
  const pb = m.challenge.proficiencyBonus ?? 2;
  const mod = (a: Ability) => modifier(m.abilities[a].score);
  const skillAbility = new Map(SKILLS.map((s) => [s.name, s.ability]));
  const entries = m.skills?.entries ?? [];
  const ranges = senseRanges(m.senses.text);
  return {
    name: m.name,
    group: m.group ?? "",
    sizes: (m.meta.sizes ?? ["Medium"]) as MonsterSize[],
    type: m.meta.type ?? "",
    alignment: m.meta.alignment,
    ac: String(m.armorClass.value ?? 10),
    acNote: m.armorClass.note ?? "",
    hitDice: String(m.hitPoints.dice ?? 1),
    hitDie: String(m.hitPoints.die ?? 8),
    speeds: {
      walk: String(m.speed.walk ?? 30),
      ...(Object.fromEntries(SPEED_KINDS.map((k) => [k, m.speed[k] ? String(m.speed[k]) : ""])) as Record<(typeof SPEED_KINDS)[number], string>),
    },
    hover: m.speed.hover ?? false,
    scores: Object.fromEntries(ABILITIES.map((a) => [a, String(m.abilities[a].score)])) as Record<Ability, string>,
    // A save above the modifier is a proficient one.
    saves: ABILITIES.filter((a) => m.abilities[a].save > mod(a)),
    skills: entries.map((e) => e.name),
    expertise: entries.filter((e) => e.bonus >= mod(skillAbility.get(e.name) ?? "wis") + 2 * pb).map((e) => e.name),
    senses: Object.fromEntries(SENSES.map((s) => [s, ranges[s] ? String(ranges[s]) : ""])) as Record<Sense, string>,
    resistances: m.resistances ?? "",
    vulnerabilities: m.vulnerabilities ?? "",
    immunities: m.immunities ?? "",
    gear: m.gear ?? "",
    languages: m.languages ?? "",
    cr: m.challenge.rating ?? "1/4",
    traits: editableEntries(m.traits),
    actions: editableEntries(m.actions),
    bonusActions: editableEntries(m.bonusActions),
    reactions: editableEntries(m.reactions),
    legendaryUses: String(m.legendaryActions?.uses ?? 0),
    legendaryActions: editableEntries(m.legendaryActions?.entries),
    players: m.visibility === "players",
  };
}

const score = (text: string) => Math.min(30, Math.max(1, int(text) || 10));

/** The stat block's structured fields and their printed text. */
export function monsterFields(d: Draft): Partial<Monster> {
  const cr = challenge(d.cr);
  const pb = cr.proficiencyBonus ?? 2;
  const mod = (a: Ability) => modifier(score(d.scores[a]));
  const abilities = Object.fromEntries(
    ABILITIES.map((a) => [a, { score: score(d.scores[a]), mod: mod(a), save: mod(a) + (d.saves.includes(a) ? pb : 0) }]),
  ) as Monster["abilities"];
  const skillEntries = SKILLS.filter((s) => d.skills.includes(s.name)).map((s) => ({
    name: s.name,
    bonus: mod(s.ability) + pb * (d.expertise.includes(s.name) ? 2 : 1),
  }));
  const perception = skillEntries.find((s) => s.name === "Perception")?.bonus ?? mod("wis");
  const speeds = Object.fromEntries(SPEED_KINDS.map((k) => [k, Math.max(0, int(d.speeds[k]) || 0)]));
  const uses = Math.max(0, int(d.legendaryUses) || 0);
  const lower = d.name.trim().toLowerCase();
  const legendary = uses > 0 && d.legendaryActions.length;
  return {
    name: d.name.trim(),
    group: d.group.trim(),
    meta: meta(d.sizes, d.type.trim() || "Monstrosity", d.alignment.trim() || "Unaligned"),
    armorClass: { text: String(int(d.ac) || 10), value: int(d.ac) || 10, ...(d.acNote.trim() ? { note: d.acNote.trim() } : {}) },
    initiative: initiative(mod("dex")),
    hitPoints: hitPoints(Math.max(1, int(d.hitDice) || 1), int(d.hitDie) || 8, score(d.scores.con)),
    speed: speed({ walk: Math.max(0, int(d.speeds.walk) || 0), ...speeds, hover: d.hover }),
    abilities,
    skills: skills(skillEntries),
    resistances: d.resistances.trim(),
    vulnerabilities: d.vulnerabilities.trim(),
    immunities: d.immunities.trim(),
    gear: d.gear.trim(),
    languages: d.languages.trim(),
    senses: senses(Object.fromEntries(SENSES.map((s) => [s, int(d.senses[s]) || 0])), 10 + perception),
    challenge: cr,
    traits: cleanEntries(d.traits),
    actions: cleanEntries(d.actions),
    bonusActions: cleanEntries(d.bonusActions),
    reactions: cleanEntries(d.reactions),
    legendaryActions: legendary
      ? {
          intro: `*Legendary Action Uses: ${uses}. Immediately after another creature’s turn, the ${lower} can expend a use to take one of the following actions. The ${lower} regains all expended uses at the start of each of its turns.*`,
          uses,
          entries: cleanEntries(d.legendaryActions),
        }
      : undefined,
    visibility: d.players ? "players" : "dm",
  };
}

export function MonsterForm({ entry, onClose }: { entry: StoredEntry<"monsters">; onClose: () => void }) {
  const { t } = useTranslation();
  const [d, setDraft] = useState(() => monsterDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const fields = monsterFields(d);
  const changes = diff<Monster>(entry.data, fields);
  const lists = [d.traits, d.actions, d.bonusActions, d.reactions, d.legendaryActions];
  const invalid = !d.name.trim() || !d.sizes.length || lists.some((l) => l.some((e) => !e.name.trim()));
  const abilities = fields.abilities!;

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label={t("homebrew.monsters.type")} placeholder="Monstrosity" value={d.type} onChange={(e) => set("type", e.target.value)} />
        <TextField label={t("homebrew.monsters.alignment")} placeholder="Chaotic Evil" value={d.alignment} onChange={(e) => set("alignment", e.target.value)} />
        <TextField label={t("homebrew.monsters.group")} hint={t("homebrew.monsters.groupHint")} value={d.group} onChange={(e) => set("group", e.target.value)} />
      </div>
      <CheckboxGroup legend={t("homebrew.monsters.sizes")} options={MONSTER_SIZES} selected={d.sizes} onChange={(v) => set("sizes", v)} label={(s) => t(`homebrew.monsters.sizeNames.${s}`)} />
      {!d.sizes.length && <p className="-mt-3 text-sm text-danger">{t("homebrew.species.problems.sizes")}</p>}

      <FieldGroup title={t("homebrew.monsters.defenses")}>
        <div className="grid gap-4 sm:grid-cols-4">
          <TextField label={t("homebrew.monsters.ac")} type="number" min={0} value={d.ac} onChange={(e) => set("ac", e.target.value)} />
          <TextField label={t("homebrew.monsters.acNote")} placeholder="natural armor" value={d.acNote} onChange={(e) => set("acNote", e.target.value)} />
          <TextField label={t("homebrew.monsters.hitDice")} type="number" min={1} value={d.hitDice} onChange={(e) => set("hitDice", e.target.value)} />
          <Select label={t("homebrew.monsters.hitDie")} value={d.hitDie} onChange={(e) => set("hitDie", e.target.value)} options={DIE_SIZES.map((n) => ({ value: String(n), label: `d${n}` }))} />
        </div>
        <p className="text-sm text-muted">{t("homebrew.monsters.hitPointsPreview", { hp: fields.hitPoints?.text })}</p>
        <div className="grid gap-4 sm:grid-cols-5">
          {(["walk", ...SPEED_KINDS] as const).map((k) => (
            <TextField key={k} label={t(`homebrew.monsters.speeds.${k}`)} type="number" min={0} step={5} value={d.speeds[k]} onChange={(e) => set("speeds", { ...d.speeds, [k]: e.target.value })} />
          ))}
        </div>
        {int(d.speeds.fly) > 0 && <Checkbox label={t("homebrew.monsters.hover")} checked={d.hover} onChange={(e) => set("hover", e.target.checked)} />}
      </FieldGroup>

      <FieldGroup title={t("homebrew.monsters.abilities")} hint={t("homebrew.monsters.abilitiesHint")}>
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-6">
          {ABILITIES.map((a) => (
            <TextField
              key={a}
              label={`${t(`dnd5e.abilitiesShort.${a}`)} (${signed(abilities[a].mod)})`}
              type="number"
              min={1}
              max={30}
              value={d.scores[a]}
              onChange={(e) => set("scores", { ...d.scores, [a]: e.target.value })}
            />
          ))}
        </div>
        <CheckboxGroup legend={t("homebrew.monsters.saves")} options={ABILITIES} selected={d.saves} onChange={(v) => set("saves", v)} label={(a) => `${t(`dnd5e.abilities.${a}`)} (${signed(abilities[a].save)})`} columns={3} />
        <CheckboxGroup legend={t("homebrew.monsters.skills")} options={SKILL_NAMES} selected={d.skills} onChange={(v) => set("skills", v)} label={(s) => t(`dnd5e.skills.${SKILLS.find((x) => x.name === s)!.id}`)} />
        {d.skills.length > 0 && (
          <CheckboxGroup legend={t("homebrew.monsters.expertise")} options={SKILL_NAMES.filter((s) => d.skills.includes(s))} selected={d.expertise} onChange={(v) => set("expertise", v)} label={(s) => t(`dnd5e.skills.${SKILLS.find((x) => x.name === s)!.id}`)} />
        )}
        <p className="text-sm text-muted">{t("homebrew.monsters.derivedPreview", { initiative: fields.initiative?.text, skills: fields.skills?.text ?? "—", senses: fields.senses?.text })}</p>
      </FieldGroup>

      <FieldGroup title={t("homebrew.monsters.details")}>
        <div className="grid gap-4 sm:grid-cols-4">
          {SENSES.map((s) => (
            <TextField key={s} label={t(`homebrew.monsters.senses.${s}`)} type="number" min={0} step={5} value={d.senses[s]} onChange={(e) => set("senses", { ...d.senses, [s]: e.target.value })} />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t("homebrew.monsters.resistances")} placeholder="Fire, Cold" value={d.resistances} onChange={(e) => set("resistances", e.target.value)} />
          <TextField label={t("homebrew.monsters.vulnerabilities")} value={d.vulnerabilities} onChange={(e) => set("vulnerabilities", e.target.value)} />
          <TextField label={t("homebrew.monsters.immunities")} hint={t("homebrew.monsters.immunitiesHint")} placeholder="Poison; Poisoned" value={d.immunities} onChange={(e) => set("immunities", e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("homebrew.monsters.gear")} value={d.gear} onChange={(e) => set("gear", e.target.value)} />
          <TextField label={t("homebrew.monsters.languages")} placeholder="Common, Draconic" value={d.languages} onChange={(e) => set("languages", e.target.value)} />
        </div>
        <Select
          className="w-60"
          label={t("homebrew.monsters.cr")}
          value={d.cr}
          onChange={(e) => set("cr", e.target.value)}
          options={Object.keys(CHALLENGE).map((c) => ({ value: c, label: t("homebrew.monsters.crOption", { cr: c, xp: CHALLENGE[c]!.xp.toLocaleString("en-US") }) }))}
        />
      </FieldGroup>

      <FieldGroup title={t("homebrew.monsters.traits")}>
        <EntriesEditor noun={t("homebrew.monsters.nouns.trait")} entries={d.traits} onChange={(v) => set("traits", v)} withUsage />
      </FieldGroup>
      <FieldGroup title={t("homebrew.monsters.actions")} hint={t("homebrew.monsters.actionsHint")}>
        <EntriesEditor noun={t("homebrew.monsters.nouns.action")} entries={d.actions} onChange={(v) => set("actions", v)} withUsage />
      </FieldGroup>
      <FieldGroup title={t("homebrew.monsters.bonusActions")}>
        <EntriesEditor noun={t("homebrew.monsters.nouns.bonusAction")} entries={d.bonusActions} onChange={(v) => set("bonusActions", v)} withUsage />
      </FieldGroup>
      <FieldGroup title={t("homebrew.monsters.reactions")}>
        <EntriesEditor noun={t("homebrew.monsters.nouns.reaction")} entries={d.reactions} onChange={(v) => set("reactions", v)} withUsage />
      </FieldGroup>
      <FieldGroup title={t("homebrew.monsters.legendaryActions")} hint={t("homebrew.monsters.legendaryHint")}>
        <TextField className="w-48" label={t("homebrew.monsters.legendaryUses")} type="number" min={0} max={5} value={d.legendaryUses} onChange={(e) => set("legendaryUses", e.target.value)} />
        {int(d.legendaryUses) > 0 && (
          <EntriesEditor noun={t("homebrew.monsters.nouns.legendaryAction")} entries={d.legendaryActions} onChange={(v) => set("legendaryActions", v)} />
        )}
      </FieldGroup>
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
