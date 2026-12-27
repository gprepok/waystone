import type { BuildItem } from "@waystone/schema";
import { Button, Checkbox, Select, TextField } from "@waystone/ui";
import { baseItemOptions, magicVariants, parseStartingEquipment } from "@waystone/system-dnd5e-2024";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { contentLabel } from "../components";
import { Block, type StepProps, StepHeader } from "./parts";

const EQUIPPABLE = new Set(["weapon", "armor"]);

export function EquipmentStep({ draft, setBuild, rules, sheet }: StepProps) {
  const { t } = useTranslation();
  const build = draft.build;
  const first = build.classes[0];
  const cls = first ? rules.classes.get(first.key) : undefined;
  const background = build.background ? rules.backgrounds.get(build.background.key) : undefined;
  const classOption = first?.choices?.["starting-equipment"] ?? "";
  const backgroundOption = build.background?.equipment ?? "";
  const [adding, setAdding] = useState("");
  const [addingMagic, setAddingMagic] = useState("");
  const items = build.equipment ?? [];

  /** Replace the inventory with the chosen starting options (armor, shields and weapons equipped). */
  const applyStarting = (classOpt: string, bgOpt: string) => {
    const text = [
      cls?.coreTraits.startingEquipment.options?.find((o) => o.id === classOpt)?.items,
      background?.equipment.options?.find((o) => o.id === bgOpt)?.items,
    ].filter(Boolean);
    const parsed = text.flatMap((line) => parseStartingEquipment(line ?? "", rules.items.values()));
    let armorTaken = false;
    const equipment: BuildItem[] = parsed.map((p) => {
      const item = p.item ? rules.items.get(p.item) : undefined;
      let equipped = false;
      if (item?.category === "weapon") equipped = true;
      if (item?.armor) {
        const isShield = item.armor.category === "Shield";
        equipped = isShield || !armorTaken;
        if (!isShield) armorTaken = true;
      }
      return p.item ? { item: p.item, quantity: p.quantity, ...(equipped ? { equipped } : {}) } : { name: p.name, quantity: p.quantity };
    });
    setBuild((b) => ({
      ...b,
      classes: [{ ...b.classes[0], choices: { ...b.classes[0].choices, "starting-equipment": classOpt } }, ...b.classes.slice(1)],
      ...(b.background ? { background: { ...b.background, equipment: bgOpt } } : {}),
      equipment,
    }));
  };

  const setItem = (index: number, next: BuildItem | null) =>
    setBuild((b) => ({ ...b, equipment: (b.equipment ?? []).flatMap((e, i) => (i === index ? (next ? [next] : []) : [e])) }));

  const optionList = (options: { id: string; items: string }[] | undefined) =>
    (options ?? []).map((o) => ({ value: o.id, label: `${o.id}: ${o.items}` }));

  return (
    <div className="grid gap-6">
      <StepHeader title={t("builder.steps.equipment")} intro={t("builder.equipment.intro")} />
      <Block title={t("builder.equipment.starting")} hint={t("builder.equipment.startingHint")}>
        <div className="grid gap-4 lg:grid-cols-2">
          {cls && (
            <Select
              label={t("builder.equipment.fromClass", { name: cls.name })}
              value={classOption}
              onChange={(e) => applyStarting(e.target.value, backgroundOption)}
              options={[{ value: "", label: t("builder.choose") }, ...optionList(cls.coreTraits.startingEquipment.options)]}
            />
          )}
          {background && (
            <Select
              label={t("builder.equipment.fromBackground", { name: background.name })}
              value={backgroundOption}
              onChange={(e) => applyStarting(classOption, e.target.value)}
              options={[{ value: "", label: t("builder.choose") }, ...optionList(background.equipment.options)]}
            />
          )}
        </div>
      </Block>

      <Block title={t("builder.equipment.inventory")}>
        {items.length === 0 ? (
          <p className="text-faint">{t("builder.equipment.empty")}</p>
        ) : (
          <ul className="grid divide-y divide-line">
            {items.map((e, i) => {
              const item = e.item ? rules.items.get(e.item) : undefined;
              const magic = e.item ? rules.magicItems.get(e.item) : undefined;
              const name = item?.name ?? magic?.name ?? e.name ?? e.item ?? "";
              const bases = magic ? baseItemOptions(magic, rules.items.values()) : [];
              const variants = magic ? magicVariants(magic) : [];
              return (
                <li key={i} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 text-ink">
                    {name}
                    {magic && <span className="ml-2 text-xs text-arcane-ink">{magic.rarityText}</span>}
                  </span>
                  {bases.length > 0 && (
                    <Select
                      className="w-44"
                      label={<span className="sr-only">{t("builder.equipment.base", { name })}</span>}
                      value={e.base ?? ""}
                      onChange={(ev) => setItem(i, { ...e, ...(ev.target.value ? { base: ev.target.value } : { base: undefined }) })}
                      options={[{ value: "", label: t("builder.equipment.chooseBase") }, ...bases.map((b) => ({ value: b.key, label: contentLabel(b, t) }))]}
                    />
                  )}
                  {variants.length > 0 && (
                    <Select
                      className="w-36"
                      label={<span className="sr-only">{t("builder.equipment.variant", { name })}</span>}
                      value={e.variant ?? ""}
                      onChange={(ev) => setItem(i, { ...e, ...(ev.target.value ? { variant: ev.target.value } : { variant: undefined }) })}
                      options={[{ value: "", label: t("builder.equipment.chooseVariant") }, ...variants.map((v) => ({ value: v, label: v }))]}
                    />
                  )}
                  <TextField
                    label={<span className="sr-only">{t("builder.equipment.quantity", { name })}</span>}
                    type="number"
                    min={0}
                    className="w-20"
                    value={e.quantity}
                    onChange={(ev) => setItem(i, { ...e, quantity: Math.max(0, Number(ev.target.value) || 0) })}
                  />
                  {((item && EQUIPPABLE.has(item.category)) || magic) && (
                    <Checkbox
                      label={t(magic ? "builder.equipment.worn" : "builder.equipment.equipped")}
                      checked={!!e.equipped}
                      onChange={(ev) => setItem(i, { ...e, equipped: ev.target.checked })}
                    />
                  )}
                  {magic?.attunement.required && (
                    <Checkbox
                      label={t("builder.equipment.attuned")}
                      hint={magic.attunement.by ? t("builder.equipment.attunedBy", { by: magic.attunement.by }) : undefined}
                      checked={!!e.attuned}
                      onChange={(ev) => setItem(i, { ...e, attuned: ev.target.checked })}
                    />
                  )}
                  <Button variant="ghost" size="icon" aria-label={t("builder.equipment.remove", { name })} onClick={() => setItem(i, null)}>
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <Select
            className="min-w-64 flex-1"
            label={t("builder.equipment.add")}
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            options={[
              { value: "", label: t("builder.choose") },
              ...[...rules.items.values()].sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.key, label: contentLabel(i, t) })),
            ]}
          />
          <Button
            disabled={!adding}
            onClick={() => {
              setBuild((b) => ({ ...b, equipment: [...(b.equipment ?? []), { item: adding, quantity: 1 }] }));
              setAdding("");
            }}
          >
            <Plus />
            {t("builder.equipment.addButton")}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select
            className="min-w-64 flex-1"
            label={t("builder.equipment.addMagic")}
            value={addingMagic}
            onChange={(e) => setAddingMagic(e.target.value)}
            options={[
              { value: "", label: t("builder.choose") },
              ...[...rules.magicItems.values()].sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ value: m.key, label: contentLabel(m, t) })),
            ]}
          />
          <Button
            disabled={!addingMagic}
            onClick={() => {
              setBuild((b) => ({ ...b, equipment: [...(b.equipment ?? []), { item: addingMagic, quantity: 1, equipped: true }] }));
              setAddingMagic("");
            }}
          >
            <Plus />
            {t("builder.equipment.addButton")}
          </Button>
        </div>
        <p className="text-sm text-muted">{t("builder.equipment.attunement", { count: sheet.attunement.count, limit: sheet.attunement.limit })} · {t("builder.equipment.carrying", { weight: sheet.carrying.weight, capacity: sheet.carrying.capacity })}</p>
      </Block>
    </div>
  );
}
