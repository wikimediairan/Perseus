import en from "./en.js";
import fa from "./fa.js";
import tg from "./tg.js";
export const catalogs = { en, fa, tg };
export const languages = { en: "English", fa: "فارسی", tg: "Тоҷикӣ" };
export const supported = (value) =>
  typeof value === "string" && Object.hasOwn(languages, value);

export function msg(lang = "fa", key, ...values) {
  return catalogs[lang][key].replace(/\{(\d+)\}/g, (_, n) => String(values[n]));
}
