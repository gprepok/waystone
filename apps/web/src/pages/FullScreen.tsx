import { Button } from "@waystone/ui";
import { Minimize2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/**
 * A page over the whole window (Play, a map, drawing a map): the app's sidebar and top bar make
 * way for it, and the browser goes full screen too when it allows (Esc leaves both).
 */
export function FullScreen({
  title,
  subtitle,
  onExit,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  onExit: () => void;
  /** More buttons beside "Exit full screen". */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const entered = useRef(false);
  const exit = useRef(onExit);
  exit.current = onExit;

  useEffect(() => {
    const root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) {
      root.requestFullscreen().then(
        () => {
          entered.current = true;
        },
        () => {}, // not allowed (no click, an iframe): the window-sized view still works
      );
    }
    // Esc (or the browser's own control) leaves full screen: leave this view with it.
    const onChange = () => {
      if (!document.fullscreenElement && entered.current) exit.current();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement && document.exitFullscreen) void document.exitFullscreen().catch(() => {});
    };
  }, []); // once: entering and leaving full screen are this view's start and end

  return (
    <div role="region" aria-label={t("play.fullScreen.label", { name: title })} className="fixed inset-0 z-30 overflow-y-auto bg-night">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-abyss/95 px-4 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-3 backdrop-blur md:px-6">
        <div className="min-w-0 flex-1">
          {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
          <h2 className="truncate font-display text-xl text-ink">{title}</h2>
        </div>
        {actions}
        <Button size="sm" onClick={onExit}>
          <Minimize2 />
          {t("play.fullScreen.exit")}
        </Button>
      </div>
      <div className="px-4 py-4 md:px-6">{children}</div>
    </div>
  );
}
