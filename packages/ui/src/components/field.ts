import { cn } from "../cn";

/** Shared look of text inputs, text areas and selects. */
export const fieldControl = cn(
  "rounded-md border border-line-strong bg-night px-3 text-ink placeholder:text-faint",
  "transition-[border-color,box-shadow] duration-(--dur-fast) ease-out-soft",
  "hover:border-arcane/50 focus:border-arcane focus:shadow-glow-sm focus:outline-none",
  "aria-invalid:border-danger aria-invalid:focus:shadow-[0_0_14px_-4px_rgb(255_107_129/0.6)]",
  "disabled:cursor-not-allowed disabled:opacity-60",
);
