import type { Dnd5eClass } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import { srdEntries } from "../../test/srdPack";
import * as C from "./classTexts";

const classes = srdEntries("classes") as unknown as Dnd5eClass[];

describe("class texts read like the SRD", () => {
  it.each(classes.map((c) => [c.name, c] as const))("%s", (_, cls) => {
    const ct = cls.coreTraits;
    const primary = ct.primaryAbility.abilities as C.AbilityName[];
    expect(C.primaryAbilityText(primary, / and /.test(ct.primaryAbility.text))).toBe(ct.primaryAbility.text);
    expect(C.hitDieText(ct.hitPointDie.die, cls.name)).toBe(ct.hitPointDie.text);
    expect(C.savingThrowsText(ct.savingThrows.abilities as C.AbilityName[])).toBe(ct.savingThrows.text);
    expect(C.skillsText(ct.skillProficiencies.choose, ct.skillProficiencies.options)).toBe(ct.skillProficiencies.text);
    const armor = C.ARMOR_KINDS.filter((k) => ct.armorTraining.text.includes(k));
    expect(C.armorText(armor, ct.armorTraining.text.includes("Shields"))).toBe(ct.armorTraining.text);
    const w = ct.weaponProficiencies.text;
    expect(C.weaponsText(/Simple/.test(w), /Simple and Martial|^Martial/.test(w), C.martialPropertiesOf(w))).toBe(w);
    // Multiclassing: parsed and written back.
    const m = C.multiclassOf(cls.asMulticlassCharacter);
    const casts = /spell slots/.test(cls.asMulticlassCharacter ?? "");
    const written = C.multiclassText(cls.name, { ...m, spellcasting: casts });
    expect(C.multiclassOf(written)).toEqual(m);
    // The SRD lists the Ranger's traits in another order than the other classes'.
    if (cls.name !== "Ranger") expect(written).toBe((cls.asMulticlassCharacter ?? "").replace("Hit Point Die trait from", "Hit Point Die from"));
    expect(C.asLevel1Text(cls.name)).toBe(cls.asLevel1Character);
    // The table, taken apart and put back together.
    const { extra, spells } = C.tableParts(cls.featuresTable);
    const featureNames = cls.featuresTable.rows.flatMap((r, i) => (r[2] && r[2] !== "—" ? r[2].split(", ").map((name) => ({ level: i + 1, name })) : []));
    expect(C.buildTable(featureNames, extra, spells)).toEqual({
      columns: [...cls.featuresTable.columns.filter((c) => ["Level", "Proficiency Bonus", "Class Features"].includes(c.name)), ...cls.featuresTable.columns.filter((c) => !["Level", "Proficiency Bonus", "Class Features"].includes(c.name) && !C.isSpellColumn(c)), ...cls.featuresTable.columns.filter(C.isSpellColumn)],
      rows: cls.featuresTable.rows.map((r) => {
        const cols = cls.featuresTable.columns;
        const pick = (f: (c: (typeof cols)[number]) => boolean) => cols.flatMap((c, i) => (f(c) ? [r[i]] : []));
        return [r[0], r[1], r[2], ...pick((c) => !["Level", "Proficiency Bonus", "Class Features"].includes(c.name) && !C.isSpellColumn(c)), ...pick(C.isSpellColumn)];
      }),
    });
  });
});
