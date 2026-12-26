import { Card } from "@waystone/ui";
import { Hourglass } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { NavItem } from "../shell/nav";

export function ComingSoonPage({ section }: { section: NavItem["labelKey"] }) {
  const { t } = useTranslation();
  return (
    <section className="grid gap-6">
      <h1 className="text-4xl text-ink">{t(section)}</h1>
      <Card className="flex items-start gap-4">
        <Hourglass className="mt-1 size-6 shrink-0 text-arcane" aria-hidden />
        <div className="grid gap-1">
          <p className="font-display text-xl text-ink">
            {t("comingSoon.title", { section: t(section) })}
          </p>
          <p className="text-muted">{t("comingSoon.body")}</p>
        </div>
      </Card>
    </section>
  );
}
