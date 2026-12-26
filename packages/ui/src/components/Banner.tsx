import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../cn";

export type BannerTone = "info" | "warning" | "danger";

const tones: Record<BannerTone, string> = {
  info: "border-arcane/30 bg-arcane/10 text-arcane-ink",
  warning: "border-warning/30 bg-warning/10 text-warning",
  danger: "border-danger/30 bg-danger/10 text-danger",
};

export interface BannerProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  tone?: BannerTone;
  title: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}

/** A full-width notice, e.g. "This library is read-only". */
export function Banner({ tone = "info", title, icon, action, children, className, ...props }: BannerProps) {
  return (
    <div
      role="status"
      className={cn("flex flex-wrap items-start gap-3 rounded-md border px-4 py-3", tones[tone], className)}
      {...props}
    >
      {icon && <span className="mt-0.5 shrink-0 [&_svg]:size-5">{icon}</span>}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="font-bold">{title}</p>
        {children && <div className="text-ink/80">{children}</div>}
      </div>
      {action}
    </div>
  );
}
