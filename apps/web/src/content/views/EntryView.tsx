import type {
  Dnd5eBackground,
  Dnd5eClass,
  Dnd5eFeat,
  Dnd5eItem,
  Dnd5eMagicItem,
  Dnd5eMonster,
  Dnd5eReference,
  Dnd5eRule,
  Dnd5eSpecies,
  Dnd5eSpell,
  Dnd5eSubclass,
  Dnd5eTable,
  Dnd5eTrap,
  Dnd5eWeaponProperty,
} from "@waystone/schema";
import { Badge } from "@waystone/ui";
import type { TFunction } from "i18next";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ContentEntry } from "../api";
import { MonsterStatBlock } from "./MonsterStatBlock";
import { DataTable, EntryLink, Facts, NameLink, NamedEntries, RulesText, ViewSection, useLinks } from "./parts";

/** Dynamic translation keys (e.g. equipment categories) with an English fallback. */
const label = (t: TFunction, key: string, fallback: string) =>
  (t as unknown as (k: string, o: object) => string)(key, { defaultValue: fallback });

function Names({ names }: { names: string[] }) {
  return (
    <>
      {names.map((n, i) => (
        <Fragment key={n}>
          {i > 0 && ", "}
          <NameLink name={n} />
        </Fragment>
      ))}
    </>
  );
}

function SpellView({ spell }: { spell: Dnd5eSpell }) {
  const { t } = useTranslation();
  const s = spell;
  const levelLine =
    s.level === 0
      ? t("compendium.spells.schoolCantrip", { school: s.school })
      : t("compendium.spells.levelSchool", { level: s.level, school: s.school });
  return (
    <div className="grid gap-5">
      <p className="text-lg text-muted italic">
        {levelLine} ({<Names names={s.classes} />})
      </p>
      <Facts
        items={[
          [t("compendium.spells.castingTime"), s.castingTime.text],
          [t("compendium.spells.range"), s.range.text],
          [t("compendium.spells.components"), s.components.text],
          [t("compendium.spells.duration"), s.duration.text],
        ]}
      />
      {s.description && <RulesText text={s.description} />}
      {s.higherLevels && <RulesText text={`***${t("compendium.spells.higherLevels")}.*** ${s.higherLevels}`} />}
      {s.cantripUpgrade && <RulesText text={`***${t("compendium.spells.cantripUpgrade")}.*** ${s.cantripUpgrade}`} />}
      {s.statBlocks?.map((m) => <MonsterStatBlock key={m.key} monster={m as Dnd5eMonster} />)}
    </div>
  );
}

function ClassView({ cls }: { cls: Dnd5eClass }) {
  const { t } = useTranslation();
  const links = useLinks();
  const c = cls.coreTraits;
  return (
    <div className="grid gap-8">
      <ViewSection title={t("compendium.classes.coreTraits", { name: cls.name })}>
        <Facts
          items={[
            [t("compendium.classes.primaryAbility"), c.primaryAbility.text],
            [t("compendium.classes.hitPointDie"), c.hitPointDie.text],
            [t("compendium.classes.savingThrows"), c.savingThrows.text],
            [t("compendium.classes.skills"), c.skillProficiencies.text],
            [t("compendium.classes.weapons"), c.weaponProficiencies?.text],
            [t("compendium.classes.tools"), c.toolProficiencies?.text],
            [t("compendium.classes.armor"), c.armorTraining?.text],
            [t("compendium.classes.startingEquipment"), c.startingEquipment.text],
          ]}
        />
      </ViewSection>
      {(cls.asLevel1Character || cls.asMulticlassCharacter) && (
        <ViewSection title={t("compendium.classes.becoming", { name: cls.name })}>
          {cls.asLevel1Character && (
            <RulesText text={`***${t("compendium.classes.asLevel1")}***\n\n${cls.asLevel1Character}`} />
          )}
          {cls.asMulticlassCharacter && (
            <RulesText text={`***${t("compendium.classes.asMulticlass")}***\n\n${cls.asMulticlassCharacter}`} />
          )}
        </ViewSection>
      )}
      <ViewSection title={t("compendium.classes.featuresTable", { name: cls.name })}>
        <DataTable columns={cls.featuresTable.columns} rows={cls.featuresTable.rows} />
      </ViewSection>
      <ViewSection title={t("compendium.classes.features")}>
        {cls.featuresIntro && <RulesText text={cls.featuresIntro} />}
        <Features features={cls.features} />
      </ViewSection>
      {cls.subclasses?.length ? (
        <ViewSection title={t("compendium.classes.subclasses")}>
          <ul className="grid gap-1">
            {cls.subclasses.map((key) => {
              const entry = links.byKey(key);
              return <li key={key}>{entry ? <EntryLink entry={entry} /> : key}</li>;
            })}
          </ul>
        </ViewSection>
      ) : null}
    </div>
  );
}

function Features({ features }: { features: { level: number; name: string; description: string }[] }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6">
      {features.map((f, i) => (
        <section key={i} className="grid gap-2">
          <h3 className="font-display text-lg text-ink">
            {t("compendium.classes.featureLevel", { level: f.level, name: f.name })}
          </h3>
          <RulesText text={f.description} />
        </section>
      ))}
    </div>
  );
}

function SubclassView({ subclass }: { subclass: Dnd5eSubclass }) {
  const { t } = useTranslation();
  const cls = useLinks().byKey(subclass.class);
  return (
    <div className="grid gap-6">
      {subclass.tagline && <p className="text-lg text-muted italic">{subclass.tagline}</p>}
      {cls && <Facts items={[[t("compendium.subclasses.class"), <EntryLink key="class" entry={cls} />]]} />}
      {subclass.description && <RulesText text={subclass.description} />}
      <ViewSection title={t("compendium.subclasses.features")}>
        <Features features={subclass.features} />
      </ViewSection>
    </div>
  );
}

function SpeciesView({ species }: { species: Dnd5eSpecies }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6">
      <Facts
        items={[
          [t("compendium.species.creatureType"), species.creatureType],
          [t("compendium.species.size"), species.size.text],
          [t("compendium.species.speed"), species.speed.text],
        ]}
      />
      {species.description && <RulesText text={species.description} />}
      {species.traits?.length ? (
        <ViewSection title={t("compendium.species.traits", { name: species.name })}>
          <NamedEntries entries={species.traits} />
        </ViewSection>
      ) : null}
    </div>
  );
}

function BackgroundView({ background }: { background: Dnd5eBackground }) {
  const { t } = useTranslation();
  const feat = useLinks().byKey(background.feat.key ?? "");
  return (
    <Facts
      items={[
        [t("compendium.backgrounds.abilityScores"), background.abilityScores.join(", ")],
        [t("compendium.backgrounds.feat"), feat ? <EntryLink entry={feat}>{background.feat.text}</EntryLink> : background.feat.text],
        [t("compendium.backgrounds.skills"), background.skills.join(", ")],
        [t("compendium.backgrounds.tool"), background.tool],
        [t("compendium.backgrounds.equipment"), background.equipment.text],
      ]}
    />
  );
}

function FeatView({ feat }: { feat: Dnd5eFeat }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-5">
      <p className="text-lg text-muted italic">
        {t("compendium.feats.category", { category: feat.category })}
        {feat.prerequisite && ` (${t("compendium.feats.prerequisite")}: ${feat.prerequisite})`}
      </p>
      {feat.description && <RulesText text={feat.description} />}
      {feat.repeatable && feat.repeatableText && (
        <RulesText text={`***${t("compendium.feats.repeatable")}.*** ${feat.repeatableText}`} />
      )}
    </div>
  );
}

function ItemView({ item }: { item: Dnd5eItem }) {
  const { t } = useTranslation();
  const e = (k: string) => t(`compendium.equipment.${k}` as "compendium.equipment.cost");
  const w = item.weapon;
  const a = item.armor;
  const tool = item.tool;
  const facts: [ReactNode, ReactNode][] = [
    [e("category"), label(t, `compendium.equipment.categories.${item.category}`, item.category)],
    [e("cost"), item.cost?.text],
    [e("weight"), item.weight?.text],
  ];
  if (w) {
    facts.push(
      [e("weapon"), `${w.category} ${w.type}`],
      [e("damage"), w.damage.text],
      [e("properties"), w.propertiesText],
      [e("mastery"), w.mastery && <NameLink name={w.mastery} />],
    );
  }
  if (a) {
    facts.push(
      [e("armorClass"), a.armorClass.text],
      [e("strength"), a.strength?.text],
      [e("stealth"), a.stealthDisadvantage ? e("stealthDisadvantage") : undefined],
      [e("donDoff"), a.donDoff],
    );
  }
  if (tool) {
    facts.push([e("ability"), tool.ability], [e("utilize"), tool.utilize], [e("craft"), tool.craft && <Names names={tool.craft} />]);
  }
  if (item.ammunition) facts.push([e("amount"), item.ammunition.amount], [e("storage"), item.ammunition.storage]);
  if (item.mount) facts.push([e("carryingCapacity"), item.mount.carryingCapacity?.text]);
  if (item.vessel) {
    const v = item.vessel;
    facts.push(
      [e("speed"), v.speed],
      [e("crew"), v.crew],
      [e("passengers"), v.passengers],
      [e("cargo"), v.cargoTons],
      [e("armorClass"), v.armorClass],
      [e("hitPoints"), v.hitPoints],
      [e("damageThreshold"), v.damageThreshold],
    );
  }
  if (item.service) facts.push([e("availability"), item.service.availability]);
  if (item.poison) facts.push([e("poisonType"), item.poison.type]);
  return (
    <div className="grid gap-5">
      <Facts items={facts} />
      {item.description && <RulesText text={item.description} />}
    </div>
  );
}

function MagicItemView({ item }: { item: Dnd5eMagicItem }) {
  return (
    <div className="grid gap-5">
      <p className="text-lg text-muted italic">{item.metaText}</p>
      {item.description && <RulesText text={item.description} />}
      {item.statBlocks?.map((m) => <MonsterStatBlock key={m.key} monster={m as Dnd5eMonster} />)}
    </div>
  );
}

function RuleView({ rule }: { rule: Dnd5eRule }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-5">
      {rule.tags?.length ? (
        <div className="flex gap-2">
          {rule.tags.map((tag) => (
            <Badge key={tag} tone="arcane">
              {tag}
            </Badge>
          ))}
        </div>
      ) : null}
      <RulesText text={rule.description} />
      {rule.lists?.length ? (
        <p>
          <span className="font-bold text-ink">{t("compendium.rules.includes")}:</span> <Names names={rule.lists} />
        </p>
      ) : null}
    </div>
  );
}

function TrapView({ trap }: { trap: Dnd5eTrap }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-5">
      <p className="text-lg text-muted italic">{trap.severityText}</p>
      <Facts
        items={[
          [t("compendium.traps.trigger"), trap.trigger],
          [t("compendium.traps.duration"), trap.duration],
        ]}
      />
      <RulesText text={trap.description} />
      {trap.detectAndDisarm && <RulesText text={`***${t("compendium.traps.detectAndDisarm")}.*** ${trap.detectAndDisarm}`} />}
      {trap.atHigherLevels && <RulesText text={`***${t("compendium.traps.atHigherLevels")}.*** ${trap.atHigherLevels}`} />}
      {trap.otherParts?.length ? <NamedEntries entries={trap.otherParts} /> : null}
    </div>
  );
}

/** The body of a compendium entry, laid out for its kind. */
export function EntryView({ kind, entry }: { kind: string; entry: ContentEntry }) {
  const { t } = useTranslation();
  const any = entry as unknown;
  switch (kind) {
    case "spells":
      return <SpellView spell={any as Dnd5eSpell} />;
    case "monsters":
      return <MonsterStatBlock monster={any as Dnd5eMonster} heading={false} />;
    case "classes":
      return <ClassView cls={any as Dnd5eClass} />;
    case "subclasses":
      return <SubclassView subclass={any as Dnd5eSubclass} />;
    case "species":
      return <SpeciesView species={any as Dnd5eSpecies} />;
    case "backgrounds":
      return <BackgroundView background={any as Dnd5eBackground} />;
    case "feats":
      return <FeatView feat={any as Dnd5eFeat} />;
    case "equipment":
      return <ItemView item={any as Dnd5eItem} />;
    case "magic-items":
      return <MagicItemView item={any as Dnd5eMagicItem} />;
    case "rules":
      return <RuleView rule={any as Dnd5eRule} />;
    case "traps":
      return <TrapView trap={any as Dnd5eTrap} />;
    case "tables": {
      const table = any as Dnd5eTable;
      return <DataTable columns={table.columns} rows={table.rows} />;
    }
    case "weapon-properties": {
      const p = any as Dnd5eWeaponProperty;
      return (
        <div className="grid gap-4">
          <p className="text-lg text-muted italic">
            {p.type === "mastery" ? t("compendium.weaponProperties.mastery") : t("compendium.weaponProperties.property")}
          </p>
          <RulesText text={p.description} />
        </div>
      );
    }
    case "references": {
      const r = any as Dnd5eReference;
      return <RulesText text={r.description} />;
    }
    default:
      return typeof entry.description === "string" ? <RulesText text={entry.description} /> : null;
  }
}
