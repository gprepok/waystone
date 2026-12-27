import type { LightStatBlock } from "@waystone/schema";
import { ABILITIES, abilityModifier } from "@waystone/system-dnd5e-2024";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RulesText } from "./parts";

const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

function Line({ label, children }: { label: ReactNode; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p>
      <span className="font-bold text-ink">{label}</span> {children}
    </p>
  );
}

function Block({ title, text }: { title: ReactNode; text?: string }) {
  if (!text) return null;
  return (
    <section className="grid gap-2">
      <h3 className="border-b border-arcane/40 pb-0.5 font-display text-lg text-arcane-ink">{title}</h3>
      <RulesText text={text} />
    </section>
  );
}

/** An NPC's light stat block, laid out like the compendium's monster stat blocks. */
export function LightStatBlockView({ name, stats }: { name: string; stats: LightStatBlock }) {
  const { t } = useTranslation();
  const m = "compendium.monsters";
  return (
    <article aria-label={t("npcs.statBlockOf", { name })} className="grid max-w-3xl gap-4 rounded-lg border border-arcane/30 bg-surface/80 p-5 shadow-panel">
      <header className="grid gap-0.5">
        <h2 className="font-display text-2xl text-ink">{name}</h2>
        {stats.creature && <p className="text-muted italic">{stats.creature}</p>}
      </header>
      {(stats.armorClass || stats.initiative || stats.hitPoints || stats.speed) && (
        <div className="grid gap-1 border-y border-line py-3">
          <p className="flex flex-wrap gap-x-6 gap-y-1">
            {stats.armorClass && (
              <span>
                <span className="font-bold text-ink">{t(`${m}.ac`)}</span> {stats.armorClass}
              </span>
            )}
            {stats.initiative && (
              <span>
                <span className="font-bold text-ink">{t(`${m}.initiative`)}</span> {stats.initiative}
              </span>
            )}
          </p>
          <Line label={t(`${m}.hp`)}>{stats.hitPoints}</Line>
          <Line label={t(`${m}.speed`)}>{stats.speed}</Line>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ABILITIES.map((a) => {
          const score = stats.abilities[a];
          const mod = abilityModifier(score);
          return (
            <div key={a} className="grid justify-items-center rounded-md border border-line bg-night/60 px-1 py-2 text-center">
              <span className="text-xs font-bold tracking-[0.1em] text-arcane-ink uppercase">{t(`${m}.abilities.${a}`)}</span>
              <span className="font-mono text-lg text-ink">{score}</span>
              <span className="font-mono text-xs text-muted">
                {t(`${m}.mod`)} {signed(mod)} · {t(`${m}.save`)} {signed(stats.saves?.[a] ?? mod)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="grid gap-1 border-y border-line py-3 empty:hidden">
        <Line label={t(`${m}.skills`)}>{stats.skills}</Line>
        <Line label={t(`${m}.vulnerabilities`)}>{stats.vulnerabilities}</Line>
        <Line label={t(`${m}.resistances`)}>{stats.resistances}</Line>
        <Line label={t(`${m}.immunities`)}>{stats.immunities}</Line>
        <Line label={t(`${m}.gear`)}>{stats.gear}</Line>
        <Line label={t(`${m}.senses`)}>{stats.senses}</Line>
        <Line label={t(`${m}.languages`)}>{stats.languages}</Line>
        <Line label={t(`${m}.challenge`)}>{stats.challenge}</Line>
      </div>
      <Block title={t(`${m}.traits`)} text={stats.traits} />
      <Block title={t(`${m}.actions`)} text={stats.actions} />
      <Block title={t(`${m}.bonusActions`)} text={stats.bonusActions} />
      <Block title={t(`${m}.reactions`)} text={stats.reactions} />
      <Block title={t(`${m}.legendaryActions`)} text={stats.legendaryActions} />
    </article>
  );
}
