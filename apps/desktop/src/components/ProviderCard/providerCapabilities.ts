import type { LLMProviderConfig, WikimediaModel } from "@perseus/core";
import { DEFAULT_OPENROUTER_MODEL, WIKIMEDIA_MODELS } from "@perseus/core";
import type { TFunction } from "i18next";

export const getProviderLabels = (
  t: TFunction,
): Record<LLMProviderConfig["kind"], string> => ({
  "9router": t("providerCard.providers.ninerouter"),
  openrouter: t("providerCard.providers.openrouter"),
  wikimedia: t("providerCard.providers.wikimedia"),
});

export const PROVIDERS_WITH_BASE_URL = new Set<LLMProviderConfig["kind"]>([
  "9router",
]);

export const PROVIDERS_WITH_API_KEY = new Set<LLMProviderConfig["kind"]>([
  "openrouter",
  "9router",
]);

export const PROVIDERS_WITH_USER_PROMPT = new Set<LLMProviderConfig["kind"]>([
  "openrouter",
  "9router",
]);

export const WIKIMEDIA_MODEL_LABELS: Record<WikimediaModel, string> = {
  "google/gemma-4-31b-it": "Gemma 4 31B IT",
  "google/gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite",
  "deepseek/deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
  "mistralai/mistral-large-4-0": "Mistral Large 4",
  "tencent/hy-mt2-30b-a3b": "Tencent Hy-MT2 30B A3B",
};

export const MODEL_PLACEHOLDER: Record<LLMProviderConfig["kind"], string> = {
  openrouter: DEFAULT_OPENROUTER_MODEL,
  "9router": "",
  wikimedia: WIKIMEDIA_MODELS[1],
};

export function createProviderConfig(
  kind: LLMProviderConfig["kind"],
): LLMProviderConfig {
  switch (kind) {
    case "9router": {
      return { kind, model: "", apiKey: "", baseUrl: "" };
    }

    case "openrouter": {
      return { kind, model: "", apiKey: "" };
    }

    case "wikimedia": {
      return { kind, model: WIKIMEDIA_MODELS[1], sessionToken: "" };
    }
  }
}
