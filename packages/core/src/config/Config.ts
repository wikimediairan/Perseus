import type { TargetWikiCode } from "./targetWikis.js";
import { DEFAULT_TARGET_WIKI } from "./targetWikis.js";

export interface OpenRouterProviderConfig {
  kind: "openrouter";
  model: string;
  apiKey: string;
}

export interface NineRouterProviderConfig {
  kind: "9router";
  model: string;
  apiKey?: string;
  baseUrl?: string;
}

export const WIKIMEDIA_MODELS = [
  "google/gemma-4-31b-it",
  "google/gemini-3.1-flash-lite",
  "deepseek/deepseek-v4-pro",
  "deepseek/deepseek-v4.1-flash",
  "mistralai/mistral-large-4-0",
  "tencent/hy-mt2-30b-a3b",
] as const;

export type WikimediaModel = (typeof WIKIMEDIA_MODELS)[number];

export interface WikimediaProviderConfig {
  kind: "wikimedia";
  model: WikimediaModel;
  sessionToken: string;
}

export type LLMProviderConfig =
  | OpenRouterProviderConfig
  | NineRouterProviderConfig
  | WikimediaProviderConfig;

export const DEFAULT_OPENROUTER_MODEL = "tencent/hy-mt2-30b-a3b";

export const DEFAULT_NINEROUTER_BASE_URL = "http://localhost:20128";

export interface PromptConfig {
  userPrompt?: string;
}

export interface PerseusConfig {
  activeProvider: LLMProviderConfig;
  prompt: PromptConfig;
  targetWiki: TargetWikiCode;
}

export const DEFAULT_CONFIG: PerseusConfig = {
  activeProvider: {
    kind: "openrouter",
    model: DEFAULT_OPENROUTER_MODEL,
    apiKey: "",
  },
  prompt: {
    userPrompt: undefined,
  },
  targetWiki: DEFAULT_TARGET_WIKI,
};
