import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import Backend from "i18next-http-backend";
import { load as loadYaml } from "js-yaml";
import { initReactI18next } from "react-i18next";

await i18n
  .use(Backend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    supportedLngs: ["en-US", "zh-CN", "zh-TW", "ja-JP"],
    fallbackLng: {
      en: ["en-US"],
      zh: ["zh-CN", "en-US"],
      "zh-TW": ["zh-TW", "zh-CN", "en-US"],
      ja: ["ja-JP", "en-US"],
      "ja-JP": ["ja-JP", "en-US"],
      default: ["en-US"],
    },
    ns: [
      "common",
      "sigtrap",
      "account",
      "user",
      "about",
      "challenge",
      "game",
      "bulletin",
      "team",
      "submission",
      "instance",
      "cluster",
      "admin",
    ],
    defaultNS: "common",
    load: "currentOnly",
    nsSeparator: ":",
    backend: {
      loadPath: "/locales/{{lng}}/{{ns}}.yaml",
      parse: (data: string) => loadYaml(data),
      requestOptions: {
        cache: "no-store",
      },
    },
    interpolation: {
      escapeValue: false,
    },
    debug: import.meta.env.DEV,
  });

export default i18n;
