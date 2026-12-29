import { PerseusError } from "../../../platform/errors/PerseusError.js";
import { chatCompletion } from "../chatProtocol.js";
import type {
  TextProviderType,
  TranslationRequest,
  TranslationResponse,
} from "../LLMProvider.js";
import { getModelProfile } from "../modelProfile.js";

export interface OpenRouterProviderConfig {
  apiKey?: string;
  model: string;
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export class OpenRouterProvider implements TextProviderType {
  readonly kind = "openrouter";

  constructor(private readonly config: OpenRouterProviderConfig) {}

  async translate(request: TranslationRequest): Promise<TranslationResponse> {
    if (!this.config.apiKey) {
      throw new PerseusError(
        "ConfigurationError",
        "No API key configured for OpenRouter.",
        {
          stage: "translation",
        },
      );
    }

    if (!this.config.model) {
      throw new PerseusError(
        "ConfigurationError",
        "No model configured for OpenRouter.",
        {
          stage: "translation",
        },
      );
    }

    const profile = getModelProfile(this.config.model);
    const limits =
      request.limits && profile
        ? {
            ...request.limits,
            maxTokens: Math.min(
              request.limits.maxTokens,
              profile.maxOutputTokens,
            ),
          }
        : request.limits;

    const { content, ...meta } = await chatCompletion({
      url: OPENROUTER_URL,
      limits,
      apiKey: this.config.apiKey,
      model: this.config.model,
      systemPrompt: request.systemPrompt,
      userMessage: request.sourceText,
      signal: request.signal,
      timeoutMs: request.timeoutMs,
      providerLabel: "OpenRouter",
      extraHeaders: { "X-Title": "Perseus" },
      omitSystemMessage: profile?.omitSystemMessage,
      temperature: profile?.temperature,
      omitReasoning: profile ? !profile.supportsReasoningParam : false,
    });

    return {
      translatedText: content,
      ...meta,
    };
  }
}
