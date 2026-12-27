import type { BuildSpell, Dnd5eSpell } from "@waystone/schema";
import { Select } from "@waystone/ui";
import { slugOf } from "@waystone/system-dnd5e-2024";
import { useTranslation } from "react-i18next";
import { Block, PickMany, type StepProps, StepHeader } from "./parts";

/** Spell lists Magic Initiate can draw from. */
const MAGIC_INITIATE_LISTS = ["Cleric", "Druid", "Wizard"];

function SpellPick({
  spells,
  selected,
  max,
  onChange,
}: {
  spells: Dnd5eSpell[];
  selected: string[];
  max: number;
  onChange: (keys: string[]) => void;
}) {
  return (
    <PickMany
      options={spells.map((s) => s.key)}
      selected={selected.filter((k) => spells.some((s) => s.key === k))}
      max={max}
      onChange={onChange}
      label={(key) => spells.find((s) => s.key === key)?.name ?? key}
    />
  );
}

export function SpellsStep({ draft, setBuild, rules, sheet }: StepProps) {
  const { t } = useTranslation();
  const spells = [...rules.spells.values()].sort((a, b) => a.name.localeCompare(b.name));
  const chosen = draft.build.spells ?? [];
  const maxSlot = Math.max(
    0,
    ...sheet.spellSlots.map((n, i) => (n > 0 ? i + 1 : 0)),
    sheet.pactMagic?.slotLevel ?? 0,
  );

  /** Replace the spells of one group (a class's cantrips, a feat's spells...). */
  const setGroup = (inGroup: (s: BuildSpell) => boolean, keys: string[], make: (key: string) => BuildSpell) =>
    setBuild((b) => ({ ...b, spells: [...(b.spells ?? []).filter((s) => !inGroup(s)), ...keys.map(make)] }));

  const magicInitiate = (draft.build.feats ?? []).filter((f) => slugOf(f.key) === "magic-initiate");

  return (
    <div className="grid gap-6">
      <StepHeader title={t("builder.steps.spells")} intro={t("builder.spells.intro")} />
      {sheet.spellcasting.length === 0 && magicInitiate.length === 0 && <p className="text-faint">{t("builder.spells.none")}</p>}

      {sheet.spellcasting.map((casting) => {
        const cls = rules.classes.get(casting.class);
        if (!cls) return null;
        const list = spells.filter((s) => s.classes.includes(cls.name));
        const forClass = (s: BuildSpell) => s.class === cls.key;
        const cantrips = chosen.filter((s) => forClass(s) && rules.spells.get(s.key)?.level === 0).map((s) => s.key);
        const prepared = chosen.filter((s) => forClass(s) && (rules.spells.get(s.key)?.level ?? 0) > 0).map((s) => s.key);
        return (
          <div key={casting.class} className="grid gap-4">
            <p className="text-muted">
              {t("builder.spells.casting", { class: cls.name, dc: casting.saveDc.total, attack: casting.attack.total })}
            </p>
            {casting.cantrips ? (
              <Block title={t("builder.spells.cantrips", { class: cls.name })}>
                <SpellPick
                  spells={list.filter((s) => s.level === 0)}
                  selected={cantrips}
                  max={casting.cantrips}
                  onChange={(keys) =>
                    setGroup((s) => forClass(s) && rules.spells.get(s.key)?.level === 0, keys, (key) => ({ key, class: cls.key }))
                  }
                />
              </Block>
            ) : null}
            {casting.spellbook !== undefined && casting.preparedSpells ? (
              <>
                {/* A Wizard copies spells into a spellbook, then prepares some of them each day. */}
                <Block title={t("builder.spells.spellbook")} hint={t("builder.spells.spellbookHint", { count: casting.spellbook, level: maxSlot })}>
                  <SpellPick
                    spells={list.filter((s) => s.level > 0 && s.level <= maxSlot)}
                    selected={prepared}
                    max={casting.spellbook}
                    onChange={(keys) =>
                      setGroup(
                        (s) => forClass(s) && (rules.spells.get(s.key)?.level ?? 0) > 0,
                        keys,
                        // Keep "prepared" on spells that stay in the book.
                        (key) => ({ key, class: cls.key, prepared: chosen.some((s) => s.key === key && s.class === cls.key && s.prepared) }),
                      )
                    }
                  />
                </Block>
                <Block title={t("builder.spells.prepared", { class: cls.name })} hint={t("builder.spells.preparedFromBook")}>
                  <SpellPick
                    spells={list.filter((s) => prepared.includes(s.key))}
                    selected={chosen.filter((s) => forClass(s) && s.prepared).map((s) => s.key)}
                    max={casting.preparedSpells}
                    onChange={(keys) =>
                      setBuild((b) => ({
                        ...b,
                        spells: (b.spells ?? []).map((s) => (forClass(s) && (rules.spells.get(s.key)?.level ?? 0) > 0 ? { ...s, prepared: keys.includes(s.key) } : s)),
                      }))
                    }
                  />
                </Block>
              </>
            ) : casting.preparedSpells ? (
              <Block title={t("builder.spells.prepared", { class: cls.name })} hint={t("builder.spells.preparedHint", { level: maxSlot })}>
                <SpellPick
                  spells={list.filter((s) => s.level > 0 && s.level <= maxSlot)}
                  selected={prepared}
                  max={casting.preparedSpells}
                  onChange={(keys) =>
                    setGroup((s) => forClass(s) && (rules.spells.get(s.key)?.level ?? 0) > 0, keys, (key) => ({ key, class: cls.key, prepared: true }))
                  }
                />
              </Block>
            ) : null}
          </div>
        );
      })}

      {magicInitiate.map((feat) => {
        const fromBackground = feat.source === "background" ? rules.backgrounds.get(draft.build.background?.key ?? "")?.feat.option : undefined;
        const listName = fromBackground ?? feat.choices?.["spell-list"] ?? "";
        const list = spells.filter((s) => listName && s.classes.includes(listName));
        const fromFeat = (s: BuildSpell) => s.feat === feat.key;
        return (
          <Block key={`${feat.key}-${feat.source}`} title={t("builder.spells.magicInitiate", { list: listName || "…" })} hint={t("builder.spells.magicInitiateHint")}>
            {!fromBackground && (
              <Select
                label={t("builder.spells.spellList")}
                value={listName}
                onChange={(e) =>
                  setBuild((b) => ({
                    ...b,
                    feats: (b.feats ?? []).map((f) => (f === feat ? { ...f, choices: { ...f.choices, "spell-list": e.target.value } } : f)),
                    spells: (b.spells ?? []).filter((s) => !fromFeat(s)),
                  }))
                }
                options={[{ value: "", label: t("builder.choose") }, ...MAGIC_INITIATE_LISTS.map((l) => ({ value: l, label: l }))]}
              />
            )}
            {listName && (
              <>
                <p className="font-medium text-ink">{t("builder.spells.featCantrips")}</p>
                <SpellPick
                  spells={list.filter((s) => s.level === 0)}
                  selected={chosen.filter((s) => fromFeat(s) && rules.spells.get(s.key)?.level === 0).map((s) => s.key)}
                  max={2}
                  onChange={(keys) => setGroup((s) => fromFeat(s) && rules.spells.get(s.key)?.level === 0, keys, (key) => ({ key, feat: feat.key }))}
                />
                <p className="font-medium text-ink">{t("builder.spells.featLevelOne")}</p>
                <SpellPick
                  spells={list.filter((s) => s.level === 1)}
                  selected={chosen.filter((s) => fromFeat(s) && rules.spells.get(s.key)?.level === 1).map((s) => s.key)}
                  max={1}
                  onChange={(keys) => setGroup((s) => fromFeat(s) && rules.spells.get(s.key)?.level === 1, keys, (key) => ({ key, feat: feat.key }))}
                />
              </>
            )}
          </Block>
        );
      })}
    </div>
  );
}
