import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enCommon from "../../../../locales/en/common.json";
import { pseudoPostProcessor } from "./pseudo";

export const SUPPORTED_LANGUAGES = ["en", "pseudo"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const defaultNS = "common";
export const resources = {
  en: { common: enCommon },
} as const;

void i18n
  .use(pseudoPostProcessor)
  .use(initReactI18next)
  .init({
    resources,
    lng: "en",
    fallbackLng: "en",
    defaultNS,
    interpolation: { escapeValue: false }, // React already escapes
  });

/** Switches language; "pseudo" renders English through the pseudo-locale post-processor. */
export function setLanguage(lang: SupportedLanguage): void {
  i18n.options.postProcess = lang === "pseudo" ? ["pseudo"] : [];
  // Re-emit so components re-render even when the underlying language stays "en".
  void i18n.changeLanguage("en").then(() => i18n.emit("languageChanged", "en"));
  document.documentElement.lang = "en";
}

export default i18n;
