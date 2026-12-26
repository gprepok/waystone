import { type HTMLAttributes, forwardRef } from "react";
import { cn } from "../cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Lifts and glows on hover/focus; use for cards that open something. */
  interactive?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { interactive, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        "rounded-lg border border-line bg-surface p-5 shadow-panel",
        interactive &&
          "cursor-pointer transition-[transform,box-shadow,border-color] duration-(--dur-base) ease-out-soft hover:-translate-y-0.5 hover:border-arcane-deep hover:shadow-lift focus-visible:-translate-y-0.5 focus-visible:shadow-lift",
        className,
      )}
      {...props}
    />
  );
});
