import type { BuildAbilityScores } from "@waystone/schema";
import { Select, TextField, cn } from "@waystone/ui";
import { ABILITIES, type Ability, POINT_BUY_BUDGET, POINT_BUY_COST, STANDARD_ARRAY, pointBuySpent } from "@waystone/system-dnd5e-2024";
import { useTranslation } from "react-i18next";
import { suggestedScores } from "../../../data/characters";
import { type StepProps, StepHeader, signed, useLabels } from "./parts";

type Method = BuildAbilityScores["method"];

export function AbilitiesStep({ draft, setBuild, sheet, rules }: StepProps) {
  const { t } = useTranslation();
  const labels = useLabels();
  const { method, base } = draft.build.abilityScores;
  const setScores = (next: Partial<BuildAbilityScores>) =>
    setBuild((b) => ({ ...b, abilityScores: { ...b.abilityScores, ...next } }));
  const setBase = (a: Ability, n: number) => setScores({ base: { ...base, [a]: n } });

  const changeMethod = (m: Method) => {
    const cls = rules.classes.get(draft.build.classes[0]?.key ?? "");
    if (m === "standard-array") setScores({ method: m, base: suggestedScores(cls) });
    else if (m === "point-buy") setScores({ method: m, base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 } });
    else setScores({ method: m });
  };

  // Standard Array: each value once.
  const used = ABILITIES.map((a) => base[a]);
  const arrayOk = method !== "standard-array" || [...used].sort((x, y) => y - x).join() === STANDARD_ARRAY.join();
  const spent = method === "point-buy" ? pointBuySpent(base) : null;

  return (
    <div className="grid gap-6">
      <StepHeader title={t("builder.steps.abilities")} intro={t("builder.abilities.intro")} />
      <Select
        label={t("builder.abilities.method")}
        value={method}
        onChange={(e) => changeMethod(e.target.value as Method)}
        options={(["standard-array", "point-buy", "rolled", "manual"] as const).map((m) => ({ value: m, label: t(`builder.abilities.methods.${m}`) }))}
      />
      {method === "standard-array" && !arrayOk && <p className="text-warning">{t("builder.abilities.arrayOnce")}</p>}
      {method === "point-buy" && (
        <p className={cn(spent !== null && spent <= POINT_BUY_BUDGET ? "text-muted" : "text-warning")}>
          {t("builder.abilities.pointsLeft", { left: POINT_BUY_BUDGET - (spent ?? 0), budget: POINT_BUY_BUDGET })}
        </p>
      )}
      <div className="max-w-full overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-left">
          <thead className="bg-raised/70 text-sm text-muted">
            <tr>
              <th scope="col" className="px-3 py-2">{t("builder.abilities.ability")}</th>
              <th scope="col" className="px-3 py-2">{t("builder.abilities.base")}</th>
              <th scope="col" className="px-3 py-2">{t("builder.abilities.bonus")}</th>
              <th scope="col" className="px-3 py-2">{t("builder.abilities.score")}</th>
              <th scope="col" className="px-3 py-2">{t("builder.abilities.modifier")}</th>
            </tr>
          </thead>
          <tbody>
            {ABILITIES.map((a) => {
              const line = sheet.abilities[a];
              const bonus = line.score.total - base[a];
              return (
                <tr key={a} className="border-t border-line">
                  <th scope="row" className="px-3 py-2 font-medium text-ink">{labels.ability(a)}</th>
                  <td className="px-3 py-2">
                    {method === "standard-array" ? (
                      <Select
                        label={<span className="sr-only">{labels.ability(a)}</span>}
                        value={String(base[a])}
                        onChange={(e) => setBase(a, Number(e.target.value))}
                        options={STANDARD_ARRAY.map((n) => ({ value: String(n), label: String(n) }))}
                      />
                    ) : (
                      <TextField
                        label={<span className="sr-only">{labels.ability(a)}</span>}
                        type="number"
                        className="w-24"
                        min={method === "point-buy" ? 8 : 1}
                        max={method === "point-buy" ? 15 : method === "rolled" ? 18 : 30}
                        value={base[a]}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isInteger(n) && n >= 1 && n <= 30) setBase(a, n);
                        }}
                        hint={method === "point-buy" ? t("builder.abilities.cost", { cost: POINT_BUY_COST[base[a]] ?? "—" }) : undefined}
                      />
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-muted">{bonus ? signed(bonus) : "—"}</td>
                  <td className="px-3 py-2 font-mono text-lg text-ink">{line.score.total}</td>
                  <td className="px-3 py-2 font-mono text-arcane-ink">{signed(line.modifier)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
