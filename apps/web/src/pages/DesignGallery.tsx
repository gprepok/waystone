import {
  Badge,
  Banner,
  Button,
  Card,
  Dialog,
  DialogClose,
  type MomentKind,
  TextField,
  Tooltip,
  playMoment,
} from "@waystone/ui";
import { Dices, Info, Plus, Sparkles, Trash2, TriangleAlert, Upload } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const COLOURS = [
  ["abyss", "--color-abyss"],
  ["night", "--color-night"],
  ["surface", "--color-surface"],
  ["raised", "--color-raised"],
  ["line", "--color-line"],
  ["line-strong", "--color-line-strong"],
  ["ink", "--color-ink"],
  ["muted", "--color-muted"],
  ["faint", "--color-faint"],
  ["arcane", "--color-arcane"],
  ["arcane-deep", "--color-arcane-deep"],
  ["ember", "--color-ember"],
  ["success", "--color-success"],
  ["warning", "--color-warning"],
  ["danger", "--color-danger"],
] as const;

function Section({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-2xl text-ink">{title}</h2>
        {intro && <p className="max-w-[65ch] text-muted">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

export function DesignGallery() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-12 pb-12">
      <header className="grid gap-3">
        <h1 className="text-5xl text-ink [text-shadow:0_0_30px_rgb(165_133_255/0.45)]">
          {t("design.title")}
        </h1>
        <p className="max-w-[65ch] text-lg text-muted">{t("design.intro")}</p>
      </header>

      <Section title={t("design.moments")} intro={t("design.momentsIntro")}>
        <MomentsDemo />
      </Section>

      <Section title={t("design.colours")}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
          {COLOURS.map(([name, token]) => (
            <div key={name} className="grid gap-1.5">
              <div
                className="h-14 rounded-md border border-white/8"
                style={{ background: `var(${token})` }}
              />
              <span className="text-sm text-ink">{name}</span>
              <code className="font-mono text-[0.7rem] text-faint">{token}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title={t("design.type")}>
        <Card className="grid gap-5">
          <div className="grid gap-1">
            <span className="text-xs font-bold tracking-[0.14em] text-faint uppercase">
              {t("design.typeDisplay")}
            </span>
            <span className="font-display text-5xl text-ink">{t("design.sample")}</span>
          </div>
          <div className="grid gap-1">
            <span className="text-xs font-bold tracking-[0.14em] text-faint uppercase">
              {t("design.typeBody")}
            </span>
            <p className="max-w-[65ch] text-lg">{t("design.sampleBody")}</p>
          </div>
          <div className="grid gap-1">
            <span className="text-xs font-bold tracking-[0.14em] text-faint uppercase">
              {t("design.typeMono")}
            </span>
            <span className="tabular font-mono text-3xl text-arcane-ink">
              AC 13 · HP 45 · +5 · DC 13
            </span>
          </div>
        </Card>
      </Section>

      <Section title={t("design.buttons")}>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">
            <Plus />
            {t("design.primary")}
          </Button>
          <Button>
            <Upload />
            {t("design.secondary")}
          </Button>
          <Button variant="ghost">{t("design.ghost")}</Button>
          <Button variant="danger">
            <Trash2 />
            {t("design.danger")}
          </Button>
          <Button size="sm">{t("design.small")}</Button>
          <Button size="icon" aria-label={t("design.roll")}>
            <Dices />
          </Button>
          <Button variant="primary" disabled>
            {t("design.primary")}
          </Button>
        </div>
      </Section>

      <Section title={t("design.badges")}>
        <div className="flex flex-wrap gap-2">
          <Badge tone="arcane">{t("design.badgeActive")}</Badge>
          <Badge tone="neutral">{t("design.badgePlanning")}</Badge>
          <Badge tone="ember">{t("design.badgeDmOnly")}</Badge>
          <Badge tone="success">{t("design.badgePlayers")}</Badge>
          <Badge tone="warning">{t("design.badgeDraft")}</Badge>
          <Badge tone="danger">{t("design.badgeConflict")}</Badge>
        </div>
      </Section>

      <Section title={t("design.fields")}>
        <Card className="grid gap-5 sm:grid-cols-2">
          <TextField
            id="demo-name"
            label={t("design.fieldName")}
            hint={t("design.fieldNameHint")}
            defaultValue="Ilvara Duskmere"
          />
          <TextField
            id="demo-level"
            label={t("design.fieldLevel")}
            error={t("design.fieldLevelError")}
            defaultValue="23"
            inputMode="numeric"
          />
        </Card>
      </Section>

      <Section title={t("design.cards")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card interactive tabIndex={0} className="grid gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-2xl text-ink">The Sunken Crown</h3>
                <p className="text-sm text-muted">Forgotten Shores · D&amp;D 5e, 2024</p>
              </div>
              <Badge tone="arcane">{t("design.badgeActive")}</Badge>
            </div>
            <dl className="grid grid-cols-3 gap-2">
              {[
                [t("design.factLevels"), "3–10"],
                [t("design.factSessions"), "6"],
                [t("design.factParty"), "4"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[0.7rem] tracking-widest text-faint uppercase">{k}</dt>
                  <dd className="tabular font-bold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="grid gap-2">
            <h3 className="text-2xl text-ink">Saltmarsh Drowner</h3>
            <p className="text-muted italic">Medium Undead, Neutral Evil</p>
            <div className="h-0.5 bg-linear-90 from-arcane via-ember to-transparent" />
            <p className="tabular text-sm">
              <b className="text-arcane-ink">AC</b> 13 · <b className="text-arcane-ink">HP</b> 45
              (6d8 + 18) · <b className="text-arcane-ink">CR</b> 2
            </p>
          </Card>
        </div>
      </Section>

      <Section title={t("design.banners")}>
        <div className="grid gap-3">
          <Banner tone="info" icon={<Info />} title={t("design.bannerInfo")} />
          <Banner
            tone="warning"
            icon={<TriangleAlert />}
            title={t("design.bannerWarning")}
            action={<Button size="sm">{t("design.secondary")}</Button>}
          >
            {t("design.bannerWarningBody")}
          </Banner>
        </div>
      </Section>

      <Section title={t("design.overlays")}>
        <div className="flex flex-wrap gap-3">
          <Dialog
            trigger={<Button>{t("design.openDialog")}</Button>}
            title={t("design.dialogTitle")}
            description={t("design.dialogBody")}
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="ghost">{t("design.ghost")}</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button variant="primary">{t("design.dialogConfirm")}</Button>
                </DialogClose>
              </>
            }
          />
          <Tooltip content={t("design.tooltipText")}>
            <Button variant="ghost">{t("design.tooltip")}</Button>
          </Tooltip>
        </div>
      </Section>
    </div>
  );
}

function MomentsDemo() {
  const { t } = useTranslation();
  const [roll, setRoll] = useState<{ die: number; total: number; n: number } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const doRoll = (forced?: number) => {
    const die = forced ?? 1 + Math.floor(Math.random() * 20);
    setRoll((prev) => ({ die, total: die + 5, n: (prev?.n ?? 0) + 1 }));
    const origin = resultRef.current ?? undefined;
    if (die === 20) playMoment("critical", { origin });
    else if (die === 1) playMoment("fumble", { origin });
  };

  const moments: [MomentKind, string, () => void][] = [
    ["critical", t("design.momentCritical"), () => doRoll(20)],
    ["fumble", t("design.momentFumble"), () => doRoll(1)],
  ];

  return (
    <Card className="grid gap-5">
      <div className="flex flex-wrap items-center gap-5">
        <Button variant="primary" onClick={() => doRoll()}>
          <Dices />
          {t("design.roll")}
        </Button>
        <div
          ref={resultRef}
          aria-live="polite"
          className="grid min-w-32 gap-0.5 rounded-md border border-line bg-night px-4 py-2"
        >
          <span
            key={roll?.n ?? 0} // remount to replay the entrance animation
            className={`ws-rise tabular font-mono text-3xl font-bold ${roll?.die === 20 ? "text-ember [text-shadow:0_0_18px_var(--color-ember)]" : "text-ink"}`}
          >
            {roll ? roll.total : "—"}
          </span>
          <span className="tabular text-xs text-muted">
            {!roll
              ? t("design.rollFormula")
              : roll.die === 20
                ? t("design.rollNat20")
                : roll.die === 1
                  ? t("design.rollNat1")
                  : t("design.rollPlain", { die: roll.die })}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {moments.map(([kind, label, run]) => (
          <Button key={kind} size="sm" onClick={run}>
            {label}
          </Button>
        ))}
        <Button size="sm" onClick={(e) => playMoment("levelUp", { origin: e.currentTarget })}>
          {t("design.momentLevelUp")}
        </Button>
        <Button size="sm" onClick={(e) => playMoment("triumph", { origin: e.currentTarget })}>
          <Sparkles />
          {t("design.momentTriumph")}
        </Button>
      </div>
    </Card>
  );
}
