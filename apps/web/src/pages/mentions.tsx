import { Link } from "@tanstack/react-router";
import { Badge, type Mention, TextArea, type TextAreaProps, cn } from "@waystone/ui";
import { type ChangeEvent, type KeyboardEvent, forwardRef, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalise, score } from "../content/search";
import { type Entity, type EntityKind, entityLink, mentionText, useBacklinks, useEntities } from "../data/entities";

const KINDS: EntityKind[] = ["world", "campaign", "location", "npc", "faction", "lore", "quest", "session", "character"];
const isKind = (k: string): k is EntityKind => (KINDS as string[]).includes(k);

/** A mention in rendered text: a link to the page, named as it is now (it may have been renamed). */
export function MentionLink({ mention }: { mention: Mention }) {
  const { t } = useTranslation();
  const { byId, ready } = useEntities();
  const entity = byId.get(mention.id);
  if (!entity || !isKind(mention.kind)) {
    return (
      <span className={cn("text-muted", ready && "line-through decoration-faint")} title={ready ? t("mentions.missing") : undefined}>
        {mention.label}
      </span>
    );
  }
  return (
    <Link {...entityLink(entity)} className="text-arcane-ink underline decoration-arcane/40 underline-offset-3 hover:decoration-arcane">
      {entity.name}
    </Link>
  );
}

/** "Mentioned in": everything whose text links to this page. */
/** `exclude`: kinds the page lists in a section of their own (a place's lore). */
export function MentionedIn({ id, exclude = [] }: { id: string; exclude?: EntityKind[] }) {
  const { t } = useTranslation();
  const backlinks = useBacklinks(id).filter((e) => !exclude.includes(e.kind));
  if (backlinks.length === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-xl text-muted">{t("mentions.mentionedIn")}</h2>
      <ul className="flex flex-wrap gap-2">
        {backlinks.map((e) => (
          <li key={e.id}>
            <Link {...entityLink(e)} className="inline-flex items-center gap-2 rounded-md border border-line bg-surface/70 px-3 py-1.5 text-ink transition-colors hover:border-arcane/60 hover:text-arcane-ink">
              {e.name}
              <Badge>{t(`mentions.kinds.${e.kind}`)}</Badge>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const MAX_SUGGESTIONS = 8;
/** "@" then up to 40 characters without spaces, brackets or another "@", right before the caret. */
const TRIGGER = /(^|\s)@([^\s@[\]()]{0,40})$/;

/**
 * A text area where typing "@" suggests people, places and everything else in the library, and
 * picking one inserts a mention (`@[Name](kind:id)`).
 */
export const MentionTextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function MentionTextArea(props, ref) {
  const { t } = useTranslation();
  const { all } = useEntities();
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement);
  const listId = useId();
  const [query, setQuery] = useState<{ text: string; start: number } | null>(null);
  const [active, setActive] = useState(0);

  const suggestions = useMemo(() => {
    if (!query) return [];
    const q = normalise(query.text);
    return all
      .map((e) => ({ e, s: score(normalise(e.name), q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name))
      .slice(0, MAX_SUGGESTIONS)
      .map((x) => x.e);
  }, [all, query]);
  const open = query !== null && suggestions.length > 0;

  const detect = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart);
    const m = TRIGGER.exec(before);
    setQuery(m ? { text: m[2] ?? "", start: before.length - (m[2]?.length ?? 0) - 1 } : null);
    setActive(0);
  };

  const pick = (e: Entity) => {
    const el = inner.current;
    if (!el || !query) return;
    const insert = `${mentionText(e)} `;
    const value = el.value.slice(0, query.start) + insert + el.value.slice(el.selectionStart);
    const caret = query.start + insert.length;
    // Let the form see the change as typing would.
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.setSelectionRange(caret, caret);
    el.focus();
    setQuery(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const chosen = suggestions[active];
        if (chosen) pick(chosen);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setQuery(null);
        return;
      }
    }
    props.onKeyDown?.(e);
  };

  return (
    <div className="relative">
      <TextArea
        {...props}
        ref={inner}
        hint={typeof props.hint === "string" ? `${props.hint} ${t("mentions.hint")}` : (props.hint ?? t("mentions.hint"))}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
          props.onChange?.(e);
          detect(e.target);
        }}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          props.onBlur?.(e);
          setQuery(null);
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("mentions.suggestions")}
          className="absolute inset-x-0 top-full z-40 mt-1 grid max-h-72 overflow-y-auto rounded-lg border border-line-strong bg-surface p-1 shadow-[0_16px_48px_-16px_rgb(0_0_0/0.9)]"
        >
          {suggestions.map((e, i) => (
            <li
              key={e.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: picking must happen before the text area loses focus
              onMouseDown={(ev) => {
                ev.preventDefault();
                pick(e);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-2 rounded-md px-3 py-2", i === active ? "bg-raised text-ink" : "text-muted")}
            >
              <span className="flex-1 truncate">{e.name}</span>
              <Badge>{t(`mentions.kinds.${e.kind}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
