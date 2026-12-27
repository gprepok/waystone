import { Fragment, type ReactNode, memo, useMemo } from "react";
import { cn } from "../cn";

/**
 * A small Markdown renderer for the subset used by rules content and user notes: paragraphs,
 * `#` headings, `- ` lists, `|` tables, `***bold italic***`, `**bold**` and `*italic*`.
 * It builds React elements directly (never HTML strings), so text can't inject markup.
 */

type Block =
  | { type: "paragraph"; lines: string[] }
  | { type: "heading"; level: number; text: string }
  | { type: "list"; items: string[] }
  | { type: "table"; header: string[]; rows: string[][] };

const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^[-*]\s+(.*)$/;
const TABLE_SEPARATOR = /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/;

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    const heading = HEADING.exec(trimmed);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1]?.length ?? 1, text: heading[2] ?? "" });
      i++;
      continue;
    }
    if (trimmed.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        const row = (lines[i] ?? "").trim();
        if (!TABLE_SEPARATOR.test(row)) rows.push(cells(row));
        i++;
      }
      const [header = [], ...body] = rows;
      blocks.push({ type: "table", header, rows: body });
      continue;
    }
    if (LIST_ITEM.test(trimmed)) {
      const items: string[] = [];
      // Items may be separated by blank lines; a list ends at the first other line.
      while (i < lines.length) {
        const current = (lines[i] ?? "").trim();
        const item = LIST_ITEM.exec(current);
        if (item) items.push(item[1] ?? "");
        else if (current) break;
        i++;
      }
      blocks.push({ type: "list", items });
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length) {
      const current = (lines[i] ?? "").trim();
      if (!current || HEADING.test(current) || current.startsWith("|") || LIST_ITEM.test(current)) break;
      paragraph.push(current);
      i++;
    }
    blocks.push({ type: "paragraph", lines: paragraph });
  }
  return blocks;
}

// A mention: @[Label](kind:ULID), e.g. @[Captain Vex](npc:01ARYZ6S41041061050R3GG28A).
const INLINE = /@\[([^\]\n]{1,200})\]\(([a-z]{2,16}):([0-9A-HJKMNP-TV-Z]{26})\)|\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(?=\S)([^*]+?)\*/g;

export interface Mention {
  label: string;
  kind: string;
  id: string;
}

export interface MarkdownProps {
  text: string;
  className?: string;
  /** Renders `*italic*` text, e.g. to link spell names to the compendium. */
  renderEmphasis?: (text: string) => ReactNode;
  /** Renders a mention, e.g. as a link to the mentioned page (default: its label). */
  renderMention?: (mention: Mention) => ReactNode;
}

interface Renderers {
  renderEmphasis?: ((text: string) => ReactNode) | undefined;
  renderMention?: ((mention: Mention) => ReactNode) | undefined;
}

function inline(text: string, r: Renderers): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const [, label, kind, id, boldItalic, bold, italic] = match;
    const key = n++;
    if (label !== undefined && kind !== undefined && id !== undefined) {
      const mention = { label, kind, id };
      out.push(<Fragment key={key}>{r.renderMention ? r.renderMention(mention) : label}</Fragment>);
    } else if (boldItalic !== undefined) {
      out.push(
        <strong key={key} className="font-bold text-ink">
          <em>{inline(boldItalic, r)}</em>
        </strong>,
      );
    } else if (bold !== undefined) {
      out.push(
        <strong key={key} className="font-bold text-ink">
          {inline(bold, r)}
        </strong>,
      );
    } else if (italic !== undefined) {
      out.push(<em key={key}>{r.renderEmphasis ? r.renderEmphasis(italic) : italic}</em>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const headingClass = ["text-2xl", "text-xl", "text-lg", "text-base", "text-base", "text-base"];

export const Markdown = memo(function Markdown({ text, className, renderEmphasis, renderMention }: MarkdownProps) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const r: Renderers = { renderEmphasis, renderMention };
  return (
    <div className={cn("grid max-w-[72ch] gap-3 leading-relaxed text-ink/90", className)}>
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading": {
            const Tag = `h${Math.min(block.level + 2, 6)}` as "h3";
            return (
              <Tag key={i} className={cn("mt-2 font-display text-ink", headingClass[block.level - 1])}>
                {inline(block.text, r)}
              </Tag>
            );
          }
          case "list":
            return (
              <ul key={i} className="grid list-disc gap-1.5 pl-5 marker:text-arcane">
                {block.items.map((item, j) => (
                  <li key={j}>{inline(item, r)}</li>
                ))}
              </ul>
            );
          case "table":
            return (
              <div key={i} className="max-w-full overflow-x-auto rounded-md border border-line">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-raised/70 text-left">
                    <tr>
                      {block.header.map((cell, j) => (
                        <th key={j} scope="col" className="px-3 py-2 font-bold text-ink">
                          {inline(cell, r)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, j) => (
                      <tr key={j} className="border-t border-line odd:bg-surface/40">
                        {row.map((cell, k) => (
                          <td key={k} className="px-3 py-1.5 align-top">
                            {inline(cell, r)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return (
              <p key={i}>
                {block.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    {inline(line, r)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
});
