import type { BuildClass, SkillId } from "@waystone/schema";
import { Select } from "@waystone/ui";
import { classLevelOneChoices, proficientWeapons } from "@waystone/system-dnd5e-2024";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { RulesText } from "../../../content/views/parts";
import { contentLabel } from "../components";
import { Block, PickMany, type StepProps, StepHeader, useLabels } from "./parts";

export function ClassStep({ draft, setBuild, rules, sheet }: StepProps) {
  const { t } = useTranslation();
  const labels = useLabels();
  const first = draft.build.classes[0];
  const cls = first ? rules.classes.get(first.key) : undefined;
  const choices = cls ? classLevelOneChoices(cls) : undefined;

  const setFirst = (update: (c: BuildClass) => BuildClass) =>
    setBuild((b) => ({ ...b, classes: [update(b.classes[0]), ...b.classes.slice(1)] }));

  const changeClass = (key: string) =>
    setBuild((b) => ({
      ...b,
      // Class-specific choices don't carry over to another class.
      classes: [{ key, level: 1 }],
      feats: (b.feats ?? []).filter((f) => f.source !== "class"),
      spells: (b.spells ?? []).filter((s) => !s.class),
    }));

  // Skills granted by the background or species can't be chosen again here.
  const granted = useMemo(() => {
    const bg = draft.build.background ? rules.backgrounds.get(draft.build.background.key) : undefined;
    const fromBg = (bg?.skills ?? []).map((n) => n.toLowerCase().replace(/\s+/g, "-") as SkillId);
    return [...fromBg, ...(draft.build.species?.skills ?? [])];
  }, [draft.build.background, draft.build.species, rules]);

  const weapons = useMemo(() => {
    const proficient = proficientWeapons(draft.build, rules);
    return [...rules.items.values()]
      .filter((i) => i.weapon?.mastery && proficient.has(i.key))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [draft.build, rules]);

  const fightingStyles = [...rules.feats.values()].filter((f) => f.category === "Fighting Style");
  const styleFeat = (draft.build.feats ?? []).find((f) => f.source === "class" && f.level === 1 && rules.feats.get(f.key)?.category === "Fighting Style");
  const proficientSkills = (Object.entries(sheet.skills) as [SkillId, (typeof sheet.skills)[SkillId]][])
    .filter(([, s]) => s.proficiency !== "none")
    .map(([id]) => id);

  return (
    <div className="grid gap-6">
      <StepHeader title={t("builder.steps.class")} intro={t("builder.class.intro")} />
      <Select
        label={t("characters.class")}
        value={first?.key ?? ""}
        onChange={(e) => changeClass(e.target.value)}
        options={[...rules.classes.values()].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.key, label: contentLabel(c, t) }))}
      />
      {cls && choices && first && (
        <>
          <p className="text-muted">
            {t("builder.class.coreTraits", {
              die: cls.coreTraits.hitPointDie.die,
              saves: cls.coreTraits.savingThrows.text,
              armor: cls.coreTraits.armorTraining?.text ?? "—",
              weapons: cls.coreTraits.weaponProficiencies?.text ?? "—",
            })}
          </p>

          <Block title={t("builder.class.skills")} hint={cls.coreTraits.skillProficiencies.text}>
            <PickMany
              options={choices.skills.options.filter((s) => !granted.includes(s))}
              selected={first.skills ?? []}
              max={choices.skills.count}
              label={labels.skill}
              onChange={(skills) => setFirst((c) => ({ ...c, skills }))}
            />
          </Block>

          {choices.expertise && (
            <Block title={t("builder.class.expertise")} hint={t("builder.class.expertiseHint")}>
              <PickMany
                options={proficientSkills}
                selected={(first.expertise ?? []).filter((s) => proficientSkills.includes(s))}
                max={choices.expertise}
                label={labels.skill}
                onChange={(expertise) => setFirst((c) => ({ ...c, expertise }))}
              />
            </Block>
          )}

          {choices.fightingStyle && (
            <Block title={t("builder.class.fightingStyle")}>
              <Select
                label={t("builder.class.fightingStyle")}
                value={styleFeat?.key ?? ""}
                onChange={(e) =>
                  setBuild((b) => ({
                    ...b,
                    feats: [
                      ...(b.feats ?? []).filter((f) => f !== styleFeat),
                      ...(e.target.value ? [{ key: e.target.value, source: "class" as const, class: cls.key, level: 1 }] : []),
                    ],
                  }))
                }
                options={[{ value: "", label: t("builder.choose") }, ...fightingStyles.map((f) => ({ value: f.key, label: contentLabel(f, t) }))]}
              />
              {styleFeat && <RulesText text={rules.feats.get(styleFeat.key)?.description ?? ""} />}
            </Block>
          )}

          {choices.weaponMasteries !== undefined && (
            <Block title={t("builder.class.weaponMastery")} hint={t("builder.class.weaponMasteryHint")}>
              <PickMany
                options={weapons.map((w) => w.key)}
                selected={first.weaponMasteries ?? []}
                max={choices.weaponMasteries}
                label={(key) => {
                  const w = rules.items.get(key);
                  return w ? `${w.name} (${w.weapon?.mastery})` : key;
                }}
                onChange={(weaponMasteries) => setFirst((c) => ({ ...c, weaponMasteries }))}
              />
            </Block>
          )}

          {choices.choices.map((choice) => {
            const feature = cls.features.find((f) => f.name === choice.feature);
            return (
              <Block key={choice.id} title={choice.feature}>
                {feature && <RulesText text={feature.description} />}
                <Select
                  label={choice.feature}
                  value={first.choices?.[choice.id] ?? ""}
                  onChange={(e) => setFirst((c) => ({ ...c, choices: { ...c.choices, [choice.id]: e.target.value } }))}
                  options={[{ value: "", label: t("builder.choose") }, ...choice.options.map((o) => ({ value: o, label: o }))]}
                />
              </Block>
            );
          })}

          <Block title={t("builder.class.features")}>
            <ul className="grid gap-1 text-muted">
              {cls.features
                .filter((f) => f.level === 1)
                .map((f) => (
                  <li key={f.name}>{f.name}</li>
                ))}
            </ul>
            <p className="text-sm text-faint">{t("builder.class.featuresHint")}</p>
          </Block>
        </>
      )}
    </div>
  );
}
