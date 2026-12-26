import { type ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "../cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "text-white bg-linear-135 from-arcane-strong to-arcane-deep shadow-glow hover:brightness-110 hover:shadow-[0_0_32px_-4px_rgb(141_107_255/0.85)]",
  secondary:
    "text-ink bg-raised border border-line-strong hover:border-arcane/60 hover:bg-[color-mix(in_oklab,var(--color-raised),var(--color-arcane)_8%)]",
  ghost: "text-muted hover:text-ink hover:bg-raised",
  danger: "text-danger bg-danger/10 border border-danger/30 hover:bg-danger/18",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-sm gap-1.5 rounded-sm",
  md: "h-10 px-4 text-[0.95rem] gap-2 rounded-md",
  icon: "size-9 rounded-md justify-center",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 cursor-pointer select-none items-center font-medium whitespace-nowrap",
        "transition-[filter,box-shadow,background-color,border-color,color,transform] duration-(--dur-fast) ease-out-soft",
        "active:translate-y-px active:scale-[0.98]",
        "disabled:pointer-events-none disabled:opacity-45",
        "[&_svg]:size-4.5 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
});
