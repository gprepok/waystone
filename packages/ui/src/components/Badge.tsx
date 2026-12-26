import type { HTMLAttributes } from "react";
import { cn } from "../cn";

export type BadgeTone = "arcane" | "ember" | "success" | "warning" | "danger" | "neutral";

const tones: Record<BadgeTone, string> = {
  arcane: "bg-arcane/16 text-arcane-ink",
  ember: "bg-ember/16 text-ember-ink",
  success: "bg-success/14 text-success",
  warning: "bg-warning/14 text-warning",
  danger: "bg-danger/14 text-danger",
  neutral: "bg-raised text-muted",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.7rem] leading-none font-bold tracking-[0.08em] uppercase",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
