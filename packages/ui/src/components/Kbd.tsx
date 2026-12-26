import type { HTMLAttributes } from "react";
import { cn } from "../cn";

export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border border-line-strong border-b-2 bg-night px-1 font-mono text-[0.68rem] text-muted",
        className,
      )}
      {...props}
    />
  );
}
