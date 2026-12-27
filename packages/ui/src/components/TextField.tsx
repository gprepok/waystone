import { Label } from "radix-ui";
import { type InputHTMLAttributes, type ReactNode, forwardRef, useId } from "react";
import { cn } from "../cn";
import { fieldControl } from "./field";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  id?: string;
  label: ReactNode;
  hint?: ReactNode;
  /** Error message; marks the field invalid and replaces the hint. */
  error?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { id, label, hint, error, className, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error || hint ? `${inputId}-desc` : undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label.Root htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </Label.Root>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn("h-10", fieldControl)}
        {...props}
      />
      {describedBy && (
        <p id={describedBy} className={cn("text-sm", error ? "text-danger" : "text-muted")}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
});
