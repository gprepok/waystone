import { Command, defaultFilter } from "cmdk";
import { Dialog as RadixDialog, VisuallyHidden } from "radix-ui";
import { type ReactNode, useEffect } from "react";
import { Kbd } from "./Kbd";

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  icon?: ReactNode;
  /** Extra search terms (synonyms, other languages). */
  keywords?: string[];
  shortcut?: string[];
  /** A second, quieter line (e.g. "Level 3 · Evocation"). */
  description?: string;
  /** Already matched by the caller (e.g. compendium search): shown without filtering. */
  preFiltered?: boolean;
  onSelect: () => void;
}

const PRE_FILTERED = "ws:pre-filtered";

/** cmdk's own matching, except for items the caller already matched (ranked after direct hits). */
function filter(value: string, search: string, keywords?: string[]): number {
  if (keywords?.includes(PRE_FILTERED)) return 0.01;
  return defaultFilter(value, search, keywords);
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CommandItem[];
  title: string;
  placeholder: string;
  emptyText: string;
  /** Called as the user types, e.g. to look up matching content. */
  onSearchChange?: (search: string) => void;
}

/** Ctrl/Cmd+K toggles the palette; call once at the app root. */
export function useCommandPaletteShortcut(onToggle: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        onToggle();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onToggle]);
}

export function CommandPalette({
  open,
  onOpenChange,
  items,
  title,
  placeholder,
  emptyText,
  onSearchChange,
}: CommandPaletteProps) {
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="ws-fade fixed inset-0 z-50 bg-overlay backdrop-blur-[2px]" />
        <RadixDialog.Content className="ws-rise fixed top-[14vh] left-1/2 z-50 w-[min(92vw,38rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-line-strong bg-surface shadow-[0_24px_80px_-20px_rgb(0_0_0/0.9),0_0_40px_-12px_rgb(165_133_255/0.35)]">
          <VisuallyHidden.Root>
            <RadixDialog.Title>{title}</RadixDialog.Title>
          </VisuallyHidden.Root>
          <Command label={title} loop filter={filter}>
            <Command.Input
              onValueChange={onSearchChange}
              placeholder={placeholder}
              className="h-14 w-full border-b border-line bg-transparent px-5 text-lg text-ink placeholder:text-faint focus:outline-none"
            />
            <Command.List className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
              <Command.Empty className="px-4 py-8 text-center text-muted">{emptyText}</Command.Empty>
              {groups.map((group) => (
                <Command.Group
                  key={group}
                  heading={group}
                  className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[0.7rem] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:tracking-[0.14em] [&_[cmdk-group-heading]]:text-faint [&_[cmdk-group-heading]]:uppercase"
                >
                  {items
                    .filter((i) => i.group === group)
                    .map((item) => (
                      <Command.Item
                        key={item.id}
                        value={`${item.label} ${item.id}`}
                        keywords={item.preFiltered ? [...(item.keywords ?? []), PRE_FILTERED] : item.keywords}
                        onSelect={() => {
                          onOpenChange(false);
                          item.onSelect();
                        }}
                        className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-ink data-[selected=true]:bg-raised data-[selected=true]:shadow-[inset_2px_0_0_var(--color-arcane)] [&_svg]:size-4.5 [&_svg]:text-muted data-[selected=true]:[&_svg]:text-arcane"
                      >
                        {item.icon}
                        <span className="grid min-w-0 flex-1">
                          <span className="truncate">{item.label}</span>
                          {item.description && <span className="truncate text-sm text-faint">{item.description}</span>}
                        </span>
                        {item.shortcut && (
                          <span className="flex gap-1">
                            {item.shortcut.map((k) => (
                              <Kbd key={k}>{k}</Kbd>
                            ))}
                          </span>
                        )}
                      </Command.Item>
                    ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
