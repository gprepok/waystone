import { Link } from "@tanstack/react-router";
import { Markdown, type Mention } from "@waystone/ui";
import { type ReactNode, createContext, useContext, useMemo } from "react";
import { type IndexEntry, entrySlug } from "../api";
import { normalise } from "../search";

/** Kinds that italic names in rules text most often refer to, most likely first. */
const LINK_PRIORITY = ["spells", "magic-items", "monsters", "feats", "rules", "equipment", "weapon-properties", "classes", "species"];

export interface Links {
  /** The entry an in-text name refers to, if any (e.g. "Fireball" -> the spell). */
  byName: (name: string) => IndexEntry | undefined;
  byKey: (key: string) => IndexEntry | undefined;
  /** A class's subclasses, from every pack (homebrew ones extend SRD classes too). */
  subclassesOf: (classKey: string) => IndexEntry[];
}

export function buildLinks(index: IndexEntry[]): Links {
  const names = new Map<string, IndexEntry>();
  const keys = new Map<string, IndexEntry>();
  const rank = (kind: string) => {
    const i = LINK_PRIORITY.indexOf(kind);
    return i < 0 ? LINK_PRIORITY.length : i;
  };
  for (const entry of index) {
    keys.set(entry.key, entry);
    const name = normalise(entry.name);
    const existing = names.get(name);
    if (!existing || rank(entry.kind) < rank(existing.kind)) names.set(name, entry);
  }
  const subclasses = index.filter((e) => e.kind === "subclasses").sort((a, b) => a.name.localeCompare(b.name));
  return {
    byName: (name) => names.get(normalise(name)),
    byKey: (key) => keys.get(key),
    subclassesOf: (classKey) => subclasses.filter((s) => s.class === classKey),
  };
}

const LinksContext = createContext<Links>({ byName: () => undefined, byKey: () => undefined, subclassesOf: () => [] });

export function LinksProvider({ index, children }: { index: IndexEntry[]; children: ReactNode }) {
  const links = useMemo(() => buildLinks(index), [index]);
  return <LinksContext.Provider value={links}>{children}</LinksContext.Provider>;
}

export const useLinks = () => useContext(LinksContext);

export function EntryLink({ entry, children }: { entry: IndexEntry; children?: ReactNode }) {
  return (
    <Link
      to="/compendium/$kind/$slug"
      params={{ kind: entry.kind, slug: entrySlug(entry.key) }}
      className="text-arcane-ink underline decoration-arcane/40 underline-offset-3 hover:decoration-arcane"
    >
      {children ?? entry.name}
    </Link>
  );
}

/** A name linked to its compendium entry when there is one, plain text otherwise. */
export function NameLink({ name }: { name: string }) {
  const entry = useLinks().byName(name);
  return entry ? <EntryLink entry={entry}>{name}</EntryLink> : <>{name}</>;
}

/** Rules text, with italic names (spells, items, conditions...) linked to their entries. */
export function RulesText({ text, className, renderMention }: { text: string; className?: string; renderMention?: (m: Mention) => ReactNode }) {
  const links = useLinks();
  return (
    <Markdown
      text={text}
      className={className}
      renderMention={renderMention}
      renderEmphasis={(t) => {
        const entry = links.byName(t);
        return entry ? <EntryLink entry={entry}>{t}</EntryLink> : t;
      }}
    />
  );
}

/** Label/value pairs, e.g. a spell's casting time, range, components and duration. */
export function Facts({ items }: { items: [ReactNode, ReactNode][] }) {
  const shown = items.filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false);
  if (shown.length === 0) return null;
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-lg border border-line bg-surface/70 p-4 sm:grid-cols-2">
      {shown.map(([label, value], i) => (
        <div key={i} className="grid gap-0.5">
          <dt className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{label}</dt>
          <dd className="text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ViewSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="border-b border-line pb-1 font-display text-xl text-arcane-ink">{title}</h2>
      {children}
    </section>
  );
}

export interface NamedText {
  name: string;
  description: string;
}

/** "***Name.*** Description" paragraphs, as traits and actions are printed. */
export function NamedEntries({ entries }: { entries: NamedText[] }) {
  return (
    <div className="grid gap-3">
      {entries.map((e, i) => (
        <RulesText key={i} text={`***${e.name}.*** ${e.description}`} />
      ))}
    </div>
  );
}

/** A plain table from columns and rows (class level tables, DM tables). */
export function DataTable({
  columns,
  rows,
}: {
  columns: { name: string; group?: string }[];
  rows: string[][];
}) {
  // Grouped columns (e.g. "Spell Slots per Spell Level") get a spanning header row.
  const groups: { name: string; span: number }[] = [];
  for (const c of columns) {
    const last = groups.at(-1);
    if (last && c.group && last.name === c.group) last.span++;
    else groups.push({ name: c.group ?? "", span: 1 });
  }
  const grouped = columns.some((c) => c.group);
  return (
    <div className="max-w-full overflow-x-auto rounded-md border border-line">
      <table className="w-full border-collapse text-sm">
        <thead className="bg-raised/70 text-left">
          {grouped && (
            <tr>
              {groups.map((g, i) => (
                <th key={i} colSpan={g.span} scope="colgroup" className="px-3 pt-2 text-center text-xs font-bold text-muted">
                  {g.name}
                </th>
              ))}
            </tr>
          )}
          <tr>
            {columns.map((c, i) => (
              <th key={i} scope="col" className="px-3 py-2 font-bold whitespace-nowrap text-ink">
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-line odd:bg-surface/40">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-1.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
