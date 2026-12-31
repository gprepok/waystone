import { xpForLevel } from "@waystone/system-dnd5e-2024";
import { cn } from "@waystone/ui";
import { useTranslation } from "react-i18next";
import { useCharacters } from "../../data/characters";
import { characterLevel } from "../../data/experience";
import type { StoredCampaign } from "../../data/worlds";

type Advancement = "milestone" | "xp";

/**
 * How the campaign's characters advance: by milestone or by XP. Switching to XP, those with no XP
 * yet start at the least for their level (nothing is written to them until they get some).
 */
export function AdvancementField({ campaign, value, onChange }: { campaign: StoredCampaign; value: Advancement; onChange: (v: Advancement) => void }) {
  const { t } = useTranslation();
  const characters = useCharacters(campaign.data.id);
  const starting = value === "xp" && characters.status === "ready" ? characters.docs.filter((c) => c.data.xp === undefined) : [];
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1.5 text-sm text-muted">{t("campaigns.advancement.label")}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["milestone", "xp"] as const).map((v) => (
          <label
            key={v}
            className={cn(
              "grid cursor-pointer gap-1 rounded-lg border p-3",
              value === v ? "border-arcane bg-arcane/8" : "border-line bg-night hover:border-line-strong",
            )}
          >
            <span className="flex items-center gap-2 text-ink">
              <input type="radio" name="advancement" value={v} checked={value === v} onChange={() => onChange(v)} className="accent-arcane" />
              {t(`campaigns.advancement.${v}`)}
            </span>
            <span className="text-sm text-muted">{t(`campaigns.advancement.${v}Hint`)}</span>
          </label>
        ))}
      </div>
      {starting.length > 0 && (
        <div className="grid gap-2 rounded-md bg-raised px-3 py-2.5 text-sm">
          <span className="text-ink">{t("campaigns.advancement.starting")}</span>
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {starting.map((c) => (
              <li key={c.path}>
                {c.data.name} · {characterLevel(c.data)}{" "}
                <span className="font-mono text-muted">{t("campaigns.advancement.startingXp", { xp: xpForLevel(characterLevel(c.data)).toLocaleString() })}</span>
              </li>
            ))}
          </ul>
          <span className="text-xs text-faint">{t("campaigns.advancement.startingHint")}</span>
        </div>
      )}
    </fieldset>
  );
}
