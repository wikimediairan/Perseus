import en from "./en.js";

export const messages = en;

export function msg(key, ...values) {
  return messages[key].replace(/\{(\d+)\}/g, (_, n) => String(values[n]));
}
