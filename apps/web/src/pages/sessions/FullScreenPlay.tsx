import { Button } from "@waystone/ui";
import { Square } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FullScreen } from "../FullScreen";

/** Play mode over the whole window, with the session's End button at hand. */
export function FullScreenPlay({
  title,
  subtitle,
  onExit,
  onEnd,
  children,
}: {
  title: string;
  subtitle: string;
  onExit: () => void;
  onEnd?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <FullScreen
      title={title}
      subtitle={subtitle}
      onExit={onExit}
      actions={
        onEnd && (
          <Button size="sm" variant="primary" onClick={onEnd}>
            <Square />
            {t("sessions.end")}
          </Button>
        )
      }
    >
      {children}
    </FullScreen>
  );
}
