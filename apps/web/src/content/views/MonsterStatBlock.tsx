import type { Dnd5eMonster } from "@waystone/schema";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NamedEntries, RulesText } from "./parts";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

const signed = (n: number | undefined) => (n === undefined ? "—" : n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

function Line({ label, children }: { label: ReactNode; children: ReactNode }) {
  if (!children) return null;
  return (
    <p>
      <span className="font-bold text-ink">{label}</span> {children}
    </p>
  );
}

function Block({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="border-b border-arcane/40 pb-0.5 font-display text-lg text-arcane-ink">{title}</h3>
      {children}
    </section>
  );
}

/** A creature's stat block, laid out as in the SRD (2024 style: modifier and save per ability). */
export function MonsterStatBlock({ monster, heading = true }: { monster: Dnd5eMonster; heading?: boolean }) {
  const { t } = useTranslation();
  const m = monster;
  return (
    <article
      aria-label={m.name}
      className="grid max-w-3xl gap-4 rounded-lg border border-arcane/30 bg-surface/80 p-5 shadow-panel"
    >
      {heading && (
        <header className="grid gap-0.5">
          <h2 className="font-display text-3xl text-ink">{m.name}</h2>
          <p className="text-muted italic">{m.meta.text}</p>
        </header>
      )}

      <div className="grid gap-1 border-y border-line py-3">
        <p className="flex flex-wrap gap-x-6 gap-y-1">
          <span>
            <span className="font-bold text-ink">{t("compendium.monsters.ac")}</span> {m.armorClass.text}
          </span>
          <span>
            <span className="font-bold text-ink">{t("compendium.monsters.initiative")}</span> {m.initiative.text}
          </span>
        </p>
        <Line label={t("compendium.monsters.hp")}>{m.hitPoints.text}</Line>
        <Line label={t("compendium.monsters.speed")}>{m.speed.text}</Line>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ABILITIES.map((a) => {
          const ability = m.abilities[a];
          return (
            <div key={a} className="grid justify-items-center rounded-md border border-line bg-night/60 px-1 py-2 text-center">
              <span className="text-xs font-bold tracking-[0.1em] text-arcane-ink uppercase">
                {t(`compendium.monsters.abilities.${a}`)}
              </span>
              <span className="font-mono text-lg text-ink">{ability.score}</span>
              <span className="font-mono text-xs text-muted">
                {t("compendium.monsters.mod")} {signed(ability.mod)} · {t("compendium.monsters.save")} {signed(ability.save)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="grid gap-1 border-y border-line py-3">
        <Line label={t("compendium.monsters.skills")}>{m.skills?.text}</Line>
        <Line label={t("compendium.monsters.vulnerabilities")}>{m.vulnerabilities}</Line>
        <Line label={t("compendium.monsters.resistances")}>{m.resistances}</Line>
        <Line label={t("compendium.monsters.immunities")}>{m.immunities}</Line>
        <Line label={t("compendium.monsters.gear")}>{m.gear}</Line>
        <Line label={t("compendium.monsters.senses")}>{m.senses.text}</Line>
        <Line label={t("compendium.monsters.languages")}>{m.languages}</Line>
        <Line label={t("compendium.monsters.challenge")}>{m.challenge.text}</Line>
      </div>

      {m.traits?.length ? (
        <Block title={t("compendium.monsters.traits")}>
          <NamedEntries entries={m.traits} />
        </Block>
      ) : null}
      {m.actions?.length ? (
        <Block title={t("compendium.monsters.actions")}>
          <NamedEntries entries={m.actions} />
        </Block>
      ) : null}
      {m.bonusActions?.length ? (
        <Block title={t("compendium.monsters.bonusActions")}>
          <NamedEntries entries={m.bonusActions} />
        </Block>
      ) : null}
      {m.reactions?.length ? (
        <Block title={t("compendium.monsters.reactions")}>
          <NamedEntries entries={m.reactions} />
        </Block>
      ) : null}
      {m.legendaryActions && (
        <Block title={t("compendium.monsters.legendaryActions")}>
          {m.legendaryActions.intro && <RulesText text={m.legendaryActions.intro} />}
          <NamedEntries entries={m.legendaryActions.entries} />
        </Block>
      )}
    </article>
  );
}
