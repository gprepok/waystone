import { DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "../cn";

export interface MenuProps {
  /** The button that opens the menu (rendered as is). */
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  onOpenChange?: (open: boolean) => void;
}

/** A dropdown menu of actions: arrow keys move, Enter picks, Escape closes. */
export function Menu({ trigger, children, align = "start", onOpenChange }: MenuProps) {
  return (
    <DropdownMenu.Root onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          className="ws-fade z-50 grid min-w-56 max-w-[min(24rem,calc(100vw-2rem))] gap-0.5 rounded-md border border-line-strong bg-raised p-1 shadow-panel"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export interface MenuItemProps {
  children: ReactNode;
  onSelect: () => void;
  icon?: ReactNode;
  /** A second line, e.g. a folder path. */
  description?: string;
  disabled?: boolean;
}

export function MenuItem({ children, onSelect, icon, description, disabled }: MenuItemProps) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      disabled={disabled}
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-sm px-2.5 py-2 text-sm text-ink outline-none select-none",
        "data-highlighted:bg-arcane/15 data-disabled:cursor-default data-disabled:opacity-50 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted",
      )}
    >
      {icon}
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate">{children}</span>
        {description && (
          <span className="truncate font-mono text-xs text-faint" title={description}>
            {description}
          </span>
        )}
      </span>
    </DropdownMenu.Item>
  );
}

export const MenuSeparator = () => <DropdownMenu.Separator className="my-1 h-px bg-line" />;

export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-xs text-faint">{children}</DropdownMenu.Label>
);
