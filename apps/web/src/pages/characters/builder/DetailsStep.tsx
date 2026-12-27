import type { CharacterDetails } from "@waystone/schema";
import { Checkbox, Select, TextField } from "@waystone/ui";
import { useTranslation } from "react-i18next";
import { MentionTextArea } from "../../mentions";
import { PlayerSelect } from "../components";
import { type StepProps, StepHeader } from "./parts";

const ALIGNMENTS = [
  "Lawful Good", "Neutral Good", "Chaotic Good",
  "Lawful Neutral", "Neutral", "Chaotic Neutral",
  "Lawful Evil", "Neutral Evil", "Chaotic Evil",
]; // prettier-ignore

export function DetailsStep({ draft, setDraft, campaign }: StepProps) {
  const { t } = useTranslation();
  const setDetail = (key: keyof CharacterDetails, value: string) =>
    setDraft((d) => ({ ...d, details: { ...d.details, [key]: value } }));

  return (
    <div className="grid gap-6">
      <StepHeader title={t("builder.steps.details")} intro={t("builder.details.intro")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("fields.name")}
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          required
          maxLength={200}
        />
        {campaign && <PlayerSelect campaign={campaign} value={draft.playerId} onChange={(playerId) => setDraft((d) => ({ ...d, playerId }))} />}
        <Select
          label={t("builder.details.alignment")}
          value={draft.details.alignment ?? ""}
          onChange={(e) => setDetail("alignment", e.target.value)}
          options={[{ value: "", label: t("builder.choose") }, ...ALIGNMENTS.map((a) => ({ value: a, label: a }))]}
        />
      </div>
      <Checkbox
        label={t("fields.visibility")}
        hint={t("builder.details.visibilityHint")}
        checked={draft.visibility === "players"}
        onChange={(e) => setDraft((d) => ({ ...d, visibility: e.target.checked ? "players" : "dm" }))}
      />
      <MentionTextArea label={t("builder.details.appearance")} hint={t("fields.descriptionHint")} value={draft.details.appearance ?? ""} onChange={(e) => setDetail("appearance", e.target.value)} rows={3} />
      <MentionTextArea label={t("builder.details.personality")} value={draft.details.personality ?? ""} onChange={(e) => setDetail("personality", e.target.value)} rows={3} />
      <MentionTextArea label={t("builder.details.backstory")} value={draft.details.backstory ?? ""} onChange={(e) => setDetail("backstory", e.target.value)} rows={6} />
    </div>
  );
}
