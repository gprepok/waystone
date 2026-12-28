import { ChevronDown } from "lucide-react";
import { Label } from "radix-ui";
import { type ReactNode, type SelectHTMLAttributes, forwardRef, useId } from "react";
import { cn } from "../cn";
import { fieldControl } from "./field";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  id?: string;
  label: ReactNode;
  hint?: ReactNode;
  options: SelectOption[];
}

/** A native select (fast, accessible, keyboard-friendly) styled like the other fields. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { id, label, hint, options, className, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-1.5", className)}>
      <Label.Root htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </Label.Root>
      <div className="relative">
        <select
          ref={ref}
          id={inputId}
          aria-describedby={hint ? `${inputId}-desc` : undefined}
          className={cn("h-10 w-full cursor-pointer appearance-none pr-9", fieldControl)}
          {...props}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-faint"
        />
      </div>
      {hint && (
        <p id={`${inputId}-desc`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
});
