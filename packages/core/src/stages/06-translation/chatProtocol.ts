import { PerseusError } from "../../platform/errors/PerseusError.js";
import type { TranslationRequest, TranslationUsage } from "./LLMProvider.js";

export interface ChatCompletionParams {
  url: string;
  apiKey?: string;
  model: string;
  systemPrompt: string;
  userMessage: string;
  extraHeaders?: Record<string, string>;
  providerLabel: string;
  limits?: TranslationRequest["limits"];
  signal?: AbortSignal;
  timeoutMs?: number;
  omitSystemMessage?: boolean;
  temperature?: number;
  omitReasoning?: boolean;
}

export interface ChatCompletionResult {
  content: string;
  generationId?: string;
  reportedCost?: number;
  usage?: TranslationUsage;
}

interface ChatCompletionResponse {
  id?: string;
  choices?: { finish_reason?: string; message?: { content?: string } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost?: number;
  };
  error?: { code?: number; message?: string };
}

function validCost(cost: unknown): cost is number {
  return (
    typeof cost === "number" &&
    Number.isFinite(cost) &&
    cost >= 0 &&
    cost <= 1_000_000
  );
}

function extractUsage(
  body: ChatCompletionResponse,
): TranslationUsage | undefined {
  const usageBody = body.usage;
  if (!usageBody) return undefined;

  const {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: totalTokens,
    cost,
  } = usageBody;
  if (
    typeof promptTokens !== "number" ||
    typeof completionTokens !== "number" ||
    typeof totalTokens !== "number" ||
    totalTokens !== promptTokens + completionTokens ||
    totalTokens === 0 ||
    ![promptTokens, completionTokens, totalTokens].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff,
    )
  )
    return undefined;
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    ...(validCost(cost) ? { cost } : {}),
  };
}

export async function chatCompletion(
  params: ChatCompletionParams,
): Promise<ChatCompletionResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(params.apiKey ? { Authorization: `Bearer ${params.apiKey}` } : {}),
    ...params.extraHeaders,
  };

  const controller = new AbortController();
  const abort = (): void => controller.abort();
  params.signal?.addEventListener("abort", abort, { once: true });
  if (params.signal?.aborted) abort();
  const timeout =
    params.timeoutMs && params.timeoutMs > 0
      ? setTimeout(abort, params.timeoutMs)
      : null;
  let response: Response;
  let body: ChatCompletionResponse;
  try {
    const messages =
      params.omitSystemMessage && !params.systemPrompt
        ? [{ role: "user", content: params.userMessage }]
        : [
            { role: "system", content: params.systemPrompt },
            { role: "user", content: params.userMessage },
          ];
    response = await fetch(params.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: params.model,
        messages,
        temperature: params.temperature ?? 0.3,
        ...(params.providerLabel === "OpenRouter" &&
          params.limits &&
          !params.omitReasoning && {
            reasoning: { enabled: false },
          }),
        ...(params.limits && {
          max_tokens: params.limits.maxTokens,
          provider: {
            require_parameters: true,
            max_price: {
              prompt: params.limits.promptUsdPerMillion,
              completion: params.limits.completionUsdPerMillion,
              request: 0,
            },
          },
        }),
      }),
      signal: controller.signal,
    });
    body = ((await response.json().catch((error) => {
      if (controller.signal.aborted) throw error;
      return {};
    })) ?? {}) as ChatCompletionResponse;
  } catch (error) {
    throw new PerseusError(
      "ProviderError",
      controller.signal.aborted
        ? `${params.providerLabel} request was cancelled or timed out.`
        : `Could not reach ${params.providerLabel}.`,
      {
        stage: "translation",
        cause: error,
        context: {
          transport: params.signal?.aborted
            ? "cancelled"
            : controller.signal.aborted
              ? "timeout"
              : "network",
          retryable: false,
        },
      },
    );
  } finally {
    if (timeout) clearTimeout(timeout);
    params.signal?.removeEventListener("abort", abort);
  }

  const usage = extractUsage(body);
  const generationId =
    typeof body.id === "string" && /^[\w.-]{1,128}$/.test(body.id)
      ? body.id
      : undefined;
  // A bill can be present even when the response lacks trustworthy token counts.
  const reportedCost = body.usage?.cost;
  const requestId =
    response.headers?.get("x-request-id") ??
    response.headers?.get("x-generation-id") ??
    response.headers?.get("cf-ray");
  const providerCode = Number.isInteger(body.error?.code)
    ? body.error?.code
    : undefined;
  const message =
    typeof body.error?.message === "string" ? body.error.message : "";
  const reason =
    /no provider serves this model|no longer available|not a valid model/i.test(
      message,
    )
      ? "model_unavailable"
      : /unsupported parameter|does not support|unsupported.*reasoning/i.test(
            message,
          )
        ? "unsupported_parameter"
        : undefined;
  const meta = {
    httpStatus: response.status,
    providerCode,
    reason,
    requestId:
      requestId && /^[a-zA-Z0-9._-]{1,128}$/.test(requestId)
        ? requestId
        : undefined,
    ...(!usage && validCost(reportedCost) && { reportedCost }),
    ...(usage && { usage }),
    ...(generationId && { generationId }),
  };
  if (
    !response.ok ||
    (body.error && providerCode && providerCode >= 400 && providerCode <= 599)
  ) {
    const status = response.ok
      ? (providerCode ?? response.status)
      : response.status;
    throw new PerseusError(
      "ProviderError",
      `${params.providerLabel} request failed (HTTP ${response.status}).`,
      {
        stage: "translation",
        context: {
          ...meta,
          status,
          retryable: [408, 429, 500, 502, 503, 504].includes(status),
        },
      },
    );
  }

  const finish = body.choices?.[0]?.finish_reason;
  if (params.limits && (body.error || (finish && finish !== "stop"))) {
    throw new PerseusError(
      "ProviderError",
      "The model did not finish its response.",
      {
        stage: "translation",
        context: { ...meta, finish, retryable: false },
      },
    );
  }
  const content = body.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    throw new PerseusError(
      "ProviderError",
      `${params.providerLabel} returned an empty translation.`,
      {
        context: { ...meta, retryable: false },
        stage: "translation",
      },
    );
  }

  return { content, ...meta };
}
