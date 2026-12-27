import { Check } from "lucide-react";
import { type InputHTMLAttributes, type ReactNode, forwardRef, useId } from "react";
import { cn } from "../cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  id?: string;
  label: ReactNode;
  hint?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { id, label, hint, className, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <span className="relative mt-0.5 inline-flex size-5 shrink-0">
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          aria-describedby={hint ? `${inputId}-desc` : undefined}
          className={cn(
            "peer size-5 cursor-pointer appearance-none rounded-sm border border-line-strong bg-night",
            "transition-[background-color,border-color,box-shadow] duration-(--dur-fast) ease-out-soft",
            "hover:border-arcane/60 checked:border-arcane checked:bg-arcane-deep checked:shadow-glow-sm",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arcane",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
          {...props}
        />
        <Check
          aria-hidden
          className="pointer-events-none absolute inset-0.5 size-4 text-white opacity-0 peer-checked:opacity-100"
        />
      </span>
      <div className="grid gap-0.5">
        <label htmlFor={inputId} className="cursor-pointer text-sm font-medium text-ink">
          {label}
        </label>
        {hint && (
          <p id={`${inputId}-desc`} className="text-sm text-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
});
