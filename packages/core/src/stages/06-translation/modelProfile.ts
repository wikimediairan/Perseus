import type {
  TargetWikiCode,
  TargetWikiDefinition,
} from "../../config/targetWikis.js";
import type { TranslationRequest } from "./LLMProvider.js";

export const HY_MT2_MODEL = "tencent/hy-mt2-30b-a3b";

export interface OpenRouterModelProfile {
  readonly id: string;
  /**
   * Translates one segment at a time as plain text instead of requiring the
   * model to echo `[[PERSEUS CHUNK ...]]` / `[[SEGMENT n]]` batch headers.
   */
  readonly plainTextSegmentProtocol: boolean;
  /**
   * Hy-MT2 documents an empty default system prompt (`hy_v3` chat template),
   * with instructions embedded in the user message.
   */
  readonly omitSystemMessage: boolean;
  /** Recommended sampling temperature from the model card. */
  readonly temperature: number;
  /** Whether to send OpenRouter's `reasoning` parameter when limits apply. */
  readonly supportsReasoningParam: boolean;
  /** Documented maximum completion tokens on OpenRouter. */
  readonly maxOutputTokens: number;
  /** Documented context window size in tokens on OpenRouter. */
  readonly contextWindowTokens: number;
  /** Perseus target wiki codes documented as supported by this model. */
  readonly supportedTargetWikis: readonly TargetWikiCode[];
}

export const MODEL_PROFILES: Readonly<Record<string, OpenRouterModelProfile>> =
  {
    [HY_MT2_MODEL]: {
      id: HY_MT2_MODEL,
      plainTextSegmentProtocol: true,
      omitSystemMessage: true,
      temperature: 0.7,
      supportsReasoningParam: false,
      maxOutputTokens: 4096,
      contextWindowTokens: 8192,
      supportedTargetWikis: ["fa"],
    },
  };

export function getModelProfile(
  model?: string,
): OpenRouterModelProfile | undefined {
  if (!model || !Object.hasOwn(MODEL_PROFILES, model)) return undefined;
  return MODEL_PROFILES[model];
}

const PROTECTED_MARKER_PATTERN = /⟪[*/]?\d+⟫/;

/**
 * Formats a single translation unit using Hy-MT2's documented user-turn
 * translation instruction format, adding the delimiter-preservation rule only
 * when the unit actually contains protected markers.
 */
export function buildPlainSegmentUserMessage(
  targetWiki: TargetWikiDefinition,
  sourceText: string,
  options: { emphasize?: boolean } = {},
): string {
  const hasMarkers = PROTECTED_MARKER_PATTERN.test(sourceText);

  if (hasMarkers) {
    const instruction = options.emphasize
      ? `Accurately translate the following text into ${targetWiki.languageName}. You must keep the exact same markers (⟪n⟫, ⟪/n⟫, ⟪*n⟫) in the output—same IDs, count, and nesting—without omitting, escaping, altering, or translating any marker. Do not leave source prose untranslated. Output only the translated result without any additional explanation:`
      : `Translate the following text into ${targetWiki.languageName}. Retain every marker like ⟪1⟫, ⟪/1⟫, or ⟪*1⟫ exactly unchanged in the translation (same count, IDs, and nesting); do not omit, escape, or translate them. Output only the translated result without any additional explanation:`;
    return `${instruction}\n${sourceText}`;
  }

  const instruction = options.emphasize
    ? `Translate the following text into ${targetWiki.languageName}. Do not leave the source text untranslated. Output only the translated result without any additional explanation:`
    : `Translate the following text into ${targetWiki.languageName}. Note that you should only output the translated result without any additional explanation:`;
  return `${instruction}\n${sourceText}`;
}

export function buildPlainSegmentRequest(
  sourceText: string,
  targetWiki: TargetWikiDefinition,
): TranslationRequest {
  return {
    systemPrompt: "",
    sourceText: buildPlainSegmentUserMessage(targetWiki, sourceText),
    targetLanguage: targetWiki.code,
  };
}
