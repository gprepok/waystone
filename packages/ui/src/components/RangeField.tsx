import { type KeyboardEvent, useEffect, useId, useState } from "react";
import { cn } from "../cn";
import { fieldControl } from "./field";

export interface RangeFieldProps {
  label: string;
  /** Shown after the number, and in the number box's name: "px", "%", "°". */
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  className?: string;
}

/**
 * A slider with a number box beside it: drag for a feel, type for an exact value. The box takes
 * any number while typing and applies it once it is within range; leaving the box (or Enter)
 * brings an out-of-range or unfinished entry back within range.
 */
export function RangeField({ label, unit, value, min, max, step = 1, onChange, className }: RangeFieldProps) {
  const id = useId();
  const [text, setText] = useState(String(value));
  // Follow the slider, and changes from elsewhere (an undo, another tool's size), but not while
  // the box already says that number: typing "1." on the way to "1.5" keeps its dot.
  useEffect(() => setText((t) => (Number(t.replace(",", ".")) === value ? t : String(value))), [value]);

  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));
  const tidy = (n: number) => Number(clamp(n).toFixed(6)); // 0.1 + 0.2 stays 0.3
  const commit = () => {
    const n = Number(text.replace(",", "."));
    if (text.trim() === "" || !Number.isFinite(n)) return setText(String(value));
    const next = tidy(n);
    setText(String(next));
    if (next !== value) onChange(next);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
  };

  return (
    <div role="group" aria-labelledby={id} className={cn("grid gap-1.5", className)}>
      <span id={id} className="text-sm font-medium text-ink">
        {label}
      </span>
      <div className="flex items-center gap-2">
        <input
          type="range"
          aria-labelledby={id}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="min-w-0 flex-1 accent-arcane"
        />
        <input
          type="number"
          inputMode="decimal"
          aria-label={`${label} (${unit})`}
          min={min}
          max={max}
          step={step}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() !== "" && n >= min && n <= max) onChange(tidy(n));
          }}
          onBlur={commit}
          onKeyDown={onKeyDown}
          className={cn("h-10 w-20 text-right font-mono", fieldControl)}
        />
        <span aria-hidden className="w-4 text-sm text-faint">
          {unit}
        </span>
      </div>
    </div>
  );
}
