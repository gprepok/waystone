import type { BuildFeat, Dnd5eCharacterBuild, SkillId } from "@waystone/schema";
import { Select } from "@waystone/ui";
import { type Ability, abilityFromName, featChoices, speciesChoices } from "@waystone/system-dnd5e-2024";
import { useTranslation } from "react-i18next";
import { RulesText } from "../../../content/views/parts";
import { contentLabel } from "../components";
import { Block, PickMany, type StepProps, StepHeader, useLabels } from "./parts";

const withoutFeats = (b: Dnd5eCharacterBuild, source: BuildFeat["source"]) => (b.feats ?? []).filter((f) => f.source !== source);

export function OriginStep({ draft, setBuild, rules }: StepProps) {
  const { t } = useTranslation();
  const labels = useLabels();
  const build = draft.build;
  const background = build.background ? rules.backgrounds.get(build.background.key) : undefined;
  const species = build.species ? rules.species.get(build.species.key) : undefined;
  const speciesOptions = species ? speciesChoices(species) : undefined;
  const bgAbilities = (background?.abilityScores ?? []).map(abilityFromName).filter(Boolean) as Ability[];
  const increases = build.background?.abilityIncreases ?? {};
  const mode = Object.keys(increases).length === 3 ? "spread" : "focus";
  const plusTwo = (Object.entries(increases).find(([, v]) => v === 2)?.[0] ?? "") as Ability | "";
  const plusOne = (Object.entries(increases).find(([, v]) => v === 1)?.[0] ?? "") as Ability | "";
  const originFeat = (build.feats ?? []).find((f) => f.source === "species");
  const originFeatEntry = originFeat ? rules.feats.get(originFeat.key) : undefined;
  const backgroundFeat = (build.feats ?? []).find((f) => f.source === "background");
  const backgroundFeatEntry = backgroundFeat ? rules.feats.get(backgroundFeat.key) : undefined;
  const setFeatSkills = (feat: BuildFeat, skills: SkillId[]) =>
    setBuild((b) => ({ ...b, feats: (b.feats ?? []).map((f) => (f === feat ? { ...f, skills } : f)) }));

  /** The skills a feat asks for (Skilled, a homebrew feat), if any. */
  const featSkills = (feat: BuildFeat | undefined, entry: typeof originFeatEntry) => {
    const skills = entry && featChoices(entry).skills;
    if (!feat || !skills) return null;
    return (
      <div className="grid gap-2">
        <p className="font-medium text-ink">{t("builder.origin.featSkills", { feat: entry.name, count: skills.count })}</p>
        <PickMany options={skills.options} selected={feat.skills ?? []} max={skills.count} label={(s: SkillId) => labels.skill(s)} onChange={(v) => setFeatSkills(feat, v)} />
      </div>
    );
  };

  const chooseBackground = (key: string) => {
    const bg = rules.backgrounds.get(key);
    setBuild((b) => ({
      ...b,
      ...(bg ? { background: { key } } : {}),
      // The background grants its Origin feat.
      feats: [...withoutFeats(b, "background"), ...(bg?.feat.key ? [{ key: bg.feat.key, source: "background" as const }] : [])],
      spells: (b.spells ?? []).filter((s) => !s.feat || b.feats?.some((f) => f.key === s.feat && f.source !== "background")),
    }));
  };

  const setIncreases = (abilityIncreases: Partial<Record<Ability, number>>) =>
    setBuild((b) => ({ ...b, background: { ...b.background!, abilityIncreases } }));

  const chooseSpecies = (key: string) =>
    setBuild((b) => {
      const { species: _old, ...rest } = b;
      return { ...rest, ...(key ? { species: { key } } : {}), feats: withoutFeats(b, "species") };
    });

  return (
    <div className="grid gap-6">
      <StepHeader title={t("builder.steps.origin")} intro={t("builder.origin.intro")} />

      <Block title={t("builder.origin.background")}>
        <Select
          label={t("builder.origin.background")}
          value={build.background?.key ?? ""}
          onChange={(e) => chooseBackground(e.target.value)}
          options={[{ value: "", label: t("builder.choose") }, ...[...rules.backgrounds.values()].map((b) => ({ value: b.key, label: contentLabel(b, t) }))]}
        />
        {background && (
          <>
            <p className="text-muted">
              {t("builder.origin.backgroundGrants", { skills: background.skills.join(", "), tool: background.tool ?? "—", feat: background.feat.text })}
            </p>
            <Select
              label={t("builder.origin.increaseMode")}
              value={mode}
              onChange={(e) =>
                setIncreases(e.target.value === "spread" ? Object.fromEntries(bgAbilities.map((a) => [a, 1])) : {})
              }
              options={[
                { value: "focus", label: t("builder.origin.focus") },
                { value: "spread", label: t("builder.origin.spread") },
              ]}
            />
            {mode === "focus" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label={t("builder.origin.plusTwo")}
                  value={plusTwo}
                  onChange={(e) => setIncreases({ ...(e.target.value ? { [e.target.value]: 2 } : {}), ...(plusOne && plusOne !== e.target.value ? { [plusOne]: 1 } : {}) })}
                  options={[{ value: "", label: t("builder.choose") }, ...bgAbilities.map((a) => ({ value: a, label: labels.ability(a) }))]}
                />
                <Select
                  label={t("builder.origin.plusOne")}
                  value={plusOne}
                  onChange={(e) => setIncreases({ ...(plusTwo && plusTwo !== e.target.value ? { [plusTwo]: 2 } : {}), ...(e.target.value ? { [e.target.value]: 1 } : {}) })}
                  options={[{ value: "", label: t("builder.choose") }, ...bgAbilities.filter((a) => a !== plusTwo).map((a) => ({ value: a, label: labels.ability(a) }))]}
                />
              </div>
            )}
            {featSkills(backgroundFeat, backgroundFeatEntry)}
          </>
        )}
      </Block>

      <Block title={t("builder.origin.species")}>
        <Select
          label={t("builder.origin.species")}
          value={build.species?.key ?? ""}
          onChange={(e) => chooseSpecies(e.target.value)}
          options={[{ value: "", label: t("builder.choose") }, ...[...rules.species.values()].map((s) => ({ value: s.key, label: contentLabel(s, t) }))]}
        />
        {species && speciesOptions && (
          <>
            <p className="text-muted">
              {t("builder.origin.speciesFacts", { type: species.creatureType, size: species.size.text, speed: species.speed.text })}
            </p>
            {species.size.options.length > 1 && (
              <Select
                label={t("builder.origin.size")}
                value={build.species?.size ?? ""}
                onChange={(e) =>
                  setBuild((b) => ({ ...b, species: { ...b.species!, ...(e.target.value ? { size: e.target.value as "Small" } : {}) } }))
                }
                options={[{ value: "", label: t("builder.choose") }, ...species.size.options.map((s) => ({ value: s, label: s }))]}
              />
            )}
            {speciesOptions.skills && (
              <div className="grid gap-2">
                <p className="font-medium text-ink">{speciesOptions.skills.feature}</p>
                <PickMany
                  options={speciesOptions.skills.options}
                  selected={build.species?.skills ?? []}
                  max={speciesOptions.skills.count}
                  label={labels.skill}
                  onChange={(skills) => setBuild((b) => ({ ...b, species: { ...b.species!, skills } }))}
                />
              </div>
            )}
            {speciesOptions.choices.map((choice) => (
              <Select
                key={choice.id}
                label={choice.feature}
                value={build.species?.choices?.[choice.id] ?? ""}
                onChange={(e) =>
                  setBuild((b) => ({ ...b, species: { ...b.species!, choices: { ...b.species?.choices, [choice.id]: e.target.value } } }))
                }
                options={[{ value: "", label: t("builder.choose") }, ...choice.options.map((o) => ({ value: o, label: o }))]}
              />
            ))}
            {speciesOptions.originFeat && (
              <div className="grid gap-2">
                <Select
                  label={t("builder.origin.originFeat", { feature: speciesOptions.originFeat.feature })}
                  value={originFeat?.key ?? ""}
                  onChange={(e) =>
                    setBuild((b) => ({
                      ...b,
                      feats: [...withoutFeats(b, "species"), ...(e.target.value ? [{ key: e.target.value, source: "species" as const }] : [])],
                    }))
                  }
                  options={[
                    { value: "", label: t("builder.choose") },
                    ...[...rules.feats.values()].filter((f) => f.category === "Origin").map((f) => ({ value: f.key, label: contentLabel(f, t) })),
                  ]}
                />
                {originFeatEntry?.description && <RulesText text={originFeatEntry.description} />}
                {featSkills(originFeat, originFeatEntry)}
              </div>
            )}
            <details className="text-sm">
              <summary className="cursor-pointer text-arcane-ink">{t("builder.origin.traits")}</summary>
              <div className="mt-2 grid gap-2">
                {(species.traits ?? []).map((tr) => (
                  <RulesText key={tr.name} text={`***${tr.name}.*** ${tr.description}`} />
                ))}
              </div>
            </details>
          </>
        )}
      </Block>
    </div>
  );
}
