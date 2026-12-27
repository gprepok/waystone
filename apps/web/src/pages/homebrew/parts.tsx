import { Button, Card, Checkbox, TextArea, TextField } from "@waystone/ui";
import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A titled group of fields in a homebrew editor. */
export function FieldGroup({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-1 font-display text-lg text-ink">{title}</legend>
      {hint && <p className="-mt-2 text-sm text-muted">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** Checkboxes for picking any of `options`. */
export function CheckboxGroup<T extends string>({
  legend,
  options,
  selected,
  onChange,
  label = (o) => o,
  columns = 3,
}: {
  legend: string;
  options: readonly T[];
  selected: readonly T[];
  onChange: (selected: T[]) => void;
  label?: (option: T) => string;
  columns?: 2 | 3 | 4;
}) {
  const cols = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4" }[columns];
  return (
    <fieldset className={`grid grid-cols-2 gap-2 ${cols}`}>
      <legend className="col-span-full mb-1 font-medium text-ink">{legend}</legend>
      {options.map((o) => (
        <Checkbox
          key={o}
          label={label(o)}
          checked={selected.includes(o)}
          // Kept in the options' order, so the saved list doesn't depend on the clicking order.
          onChange={(e) => onChange(options.filter((x) => (x === o ? e.target.checked : selected.includes(x))))}
        />
      ))}
    </fieldset>
  );
}

export interface NamedEntry {
  name: string;
  description: string;
  usage?: string;
}

/**
 * Edits a list of named entries: a species' traits, a monster's actions. Entries are edited in
 * place by position; they have no ids of their own.
 */
export function EntriesEditor({
  noun,
  entries,
  onChange,
  withUsage,
}: {
  /** "Trait", "Action"…: used in labels as "Trait 1 name". */
  noun: string;
  entries: NamedEntry[];
  onChange: (entries: NamedEntry[]) => void;
  /** Ask for "3/Day", "Recharge 5–6"… too. */
  withUsage?: boolean;
}) {
  const { t } = useTranslation();
  const update = (i: number, patch: Partial<NamedEntry>) => onChange(entries.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className="grid gap-3">
      {entries.map((e, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: entries have no id; their order is their identity
        <Card key={i} className="grid gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <TextField className="min-w-48 flex-1" label={t("homebrew.entry.name", { noun, n: i + 1 })} value={e.name} onChange={(ev) => update(i, { name: ev.target.value })} required />
            {withUsage && (
              <TextField className="w-44" label={t("homebrew.entry.usage", { noun, n: i + 1 })} placeholder="3/Day" value={e.usage ?? ""} onChange={(ev) => update(i, { usage: ev.target.value })} />
            )}
            <Button variant="ghost" aria-label={t("homebrew.entry.remove", { noun, n: i + 1 })} onClick={() => onChange(entries.filter((_, j) => j !== i))}>
              <X />
            </Button>
          </div>
          <TextArea label={t("homebrew.entry.text", { noun, n: i + 1 })} value={e.description} onChange={(ev) => update(i, { description: ev.target.value })} rows={3} />
        </Card>
      ))}
      <Button size="sm" className="w-fit" onClick={() => onChange([...entries, { name: "", description: "" }])}>
        <Plus />
        {t("homebrew.entry.add", { noun })}
      </Button>
    </div>
  );
}

/** The entries as stored: trimmed, usage only where given, and the usage kept in the name as printed. */
export function cleanEntries(entries: NamedEntry[]): { name: string; description: string; usage?: string }[] {
  return entries.map((e) => {
    const usage = e.usage?.trim();
    const name = e.name.trim();
    return { name: usage && !name.endsWith(`(${usage})`) ? `${name} (${usage})` : name, description: e.description, ...(usage ? { usage } : {}) };
  });
}

/** A stored entry back for editing: the name without its "(3/Day)". */
export function editableEntries(entries: { name: string; description: string; usage?: string }[] | undefined): NamedEntry[] {
  return (entries ?? []).map((e) => ({
    name: e.usage && e.name.endsWith(` (${e.usage})`) ? e.name.slice(0, -(e.usage.length + 3)) : e.name,
    description: e.description,
    ...(e.usage ? { usage: e.usage } : {}),
  }));
}

export const int = (text: string) => Number.parseInt(text, 10);
export const num = (text: string) => Number.parseFloat(text);
