import { Link } from "@tanstack/react-router";
import { Badge, type BadgeTone, Banner, Card } from "@waystone/ui";
import { ChevronLeft, CircleAlert, Eye, EyeOff } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CampaignStatus } from "../data/worlds";
import type { StorageError } from "../storage";

/** Page title row: heading, optional subtitle and actions on the right. */
export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="grid gap-2">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 gap-2">
          <h1 className="text-4xl break-words text-ink">{title}</h1>
          {subtitle && <div className="max-w-[65ch] text-lg text-muted">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function BackLink({ to, children }: { to: "/worlds" | "/campaigns"; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex w-fit items-center gap-1 text-sm text-muted transition-colors hover:text-arcane-ink [&_svg]:size-4"
    >
      <ChevronLeft aria-hidden />
      {children}
    </Link>
  );
}

/** Placeholder cards while a list loads, so the layout doesn't jump. */
export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-32 animate-pulse rounded-lg border border-line bg-surface/60" />
      ))}
    </div>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

export function LoadError({ error }: { error: StorageError }) {
  const { t } = useTranslation();
  return (
    <Banner tone="danger" icon={<CircleAlert />} title={t("common.loadFailed", { message: error.message })} />
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: ReactNode;
  body: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="flex flex-wrap items-start gap-4">
      <span className="mt-1 shrink-0 text-arcane [&_svg]:size-6" aria-hidden>
        {icon}
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="font-display text-xl text-ink">{title}</p>
        <p className="text-muted">{body}</p>
      </div>
      {action}
    </Card>
  );
}

export function VisibilityBadge({ visibility }: { visibility: "dm" | "players" }) {
  const { t } = useTranslation();
  return visibility === "players" ? (
    <Badge tone="arcane">
      <Eye className="size-3" aria-hidden />
      {t("common.players")}
    </Badge>
  ) : (
    <Badge>
      <EyeOff className="size-3" aria-hidden />
      {t("common.dmOnly")}
    </Badge>
  );
}

const STATUS_TONES: Record<CampaignStatus, BadgeTone> = {
  active: "success",
  planning: "arcane",
  paused: "warning",
  completed: "neutral",
};

export function StatusBadge({ status }: { status: CampaignStatus }) {
  const { t } = useTranslation();
  return <Badge tone={STATUS_TONES[status]}>{t(`campaigns.statuses.${status}`)}</Badge>;
}

/** Long user text. Markdown is shown as written until rich rendering arrives. */
export function Prose({ text }: { text: string }) {
  return <div className="max-w-[70ch] leading-relaxed whitespace-pre-wrap text-ink/90">{text}</div>;
}

/** A titled block of a detail page. */
export function Section({
  title,
  badge,
  actions,
  children,
}: {
  title: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-xl text-muted">
          {title}
          {badge}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Tags({ tags }: { tags?: string[] }) {
  if (!tags?.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className="rounded-full border border-line px-2.5 py-0.5 text-sm text-muted">
          {tag}
        </li>
      ))}
    </ul>
  );
}
