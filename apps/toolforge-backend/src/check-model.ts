import { getModelProfile } from "@perseus/core";
import { loadConfig } from "./config.js";
import { assertModelAllowed } from "./perseus/flow.js";
import { defaults, effectiveQuotaPolicy } from "./quota.js";

interface Endpoint {
  status: number;
  supported_parameters: string[];
  max_completion_tokens: number;
  pricing: { prompt: string; completion: string; request?: string };
}

async function checkModel() {
  const config = loadConfig();
  assertModelAllowed(config);
  const profile = getModelProfile(config.model);
  const policy = effectiveQuotaPolicy(config.quota ?? defaults, config.model);
  const requiredParams =
    profile && !profile.supportsReasoningParam
      ? ["max_tokens", "temperature"]
      : ["max_tokens", "temperature", "reasoning"];
  const api = "https://openrouter.ai/api/v1";
  const signal = AbortSignal.timeout(15000);
  const [key, catalog] = await Promise.all([
    fetch(`${api}/key`, {
      headers: { Authorization: `Bearer ${config.openRouterApiKey}` },
      redirect: "error",
      signal,
    }),
    fetch(`${api}/models/${config.model}/endpoints`, { signal }),
  ]);
  if (!key.ok || !catalog.ok) throw new Error("OpenRouter unavailable");
  const { data: access } = (await key.json()) as {
    data: { limit_remaining: number | null };
  };
  if (access.limit_remaining !== null && access.limit_remaining <= 0)
    throw new Error("No credit");
  const { data } = (await catalog.json()) as {
    data: { endpoints: Endpoint[] };
  };
  const supported = data.endpoints.some(
    ({ pricing, supported_parameters, max_completion_tokens, status }) =>
      status === 0 &&
      max_completion_tokens >= policy.maxOutputTokens &&
      requiredParams.every((param) => supported_parameters.includes(param)) &&
      Number(pricing.prompt) * 1_000_000 <= policy.promptUsdPerMillion &&
      Number(pricing.completion) * 1_000_000 <=
        policy.completionUsdPerMillion &&
      Number(pricing.request ?? 0) === 0,
  );
  if (!supported) throw new Error("No compatible endpoint");
  console.log(config.model);
}

checkModel().catch(() => {
  console.error(
    "OpenRouter model, access or routing constraints failed preflight",
  );
  process.exitCode = 1;
});
