import type { PerseusConfig, WikimediaModel } from "@perseus/core";
import { DEFAULT_CONFIG, PerseusError, WIKIMEDIA_MODELS } from "@perseus/core";
import { appConfigDir, join } from "@tauri-apps/api/path";
import {
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

const CONFIG_FILE_NAME = "perseus.config.json";

const LEGACY_WIKIMEDIA_MODEL_FALLBACK: Readonly<
  Record<string, WikimediaModel>
> = {
  "deepseek/deepseek-v4-pro": "deepseek/deepseek-v4.1-flash",
  "google/gemini-3.5-flash-lite": "google/gemini-3.1-flash-lite",
  "openai/gpt-5-mini": "google/gemma-4-31b-it",
  "openai/gpt-5.4-mini": "mistralai/mistral-large-4-0",
  "z-ai/glm-5.2": "google/gemma-4-31b-it",
};

function normalizeLoadedConfig(config: PerseusConfig): PerseusConfig {
  if (config.activeProvider.kind !== "wikimedia") {
    return config;
  }

  const model = config.activeProvider.model as string;
  if ((WIKIMEDIA_MODELS as readonly string[]).includes(model)) {
    return config;
  }

  const fallback = Object.hasOwn(LEGACY_WIKIMEDIA_MODEL_FALLBACK, model)
    ? LEGACY_WIKIMEDIA_MODEL_FALLBACK[model]
    : WIKIMEDIA_MODELS[0];

  return {
    ...config,
    activeProvider: {
      ...config.activeProvider,
      model: fallback,
    },
  };
}

interface ConfigLoader {
  load(): Promise<PerseusConfig>;
  save(config: PerseusConfig): Promise<void>;
}

async function configFilePath(): Promise<string> {
  const dir = await appConfigDir();
  return join(dir, CONFIG_FILE_NAME);
}

export class FileConfigLoader implements ConfigLoader {
  async load(): Promise<PerseusConfig> {
    try {
      const path = await configFilePath();

      if (!(await exists(path))) {
        return DEFAULT_CONFIG;
      }

      const raw = await readTextFile(path);
      return normalizeLoadedConfig({
        ...DEFAULT_CONFIG,
        ...(JSON.parse(raw) as Partial<PerseusConfig>),
      });
    } catch {
      return DEFAULT_CONFIG;
    }
  }

  async save(config: PerseusConfig): Promise<void> {
    try {
      const dir = await appConfigDir();

      if (!(await exists(dir))) {
        await mkdir(dir, { recursive: true });
      }

      const path = await configFilePath();
      await writeTextFile(path, JSON.stringify(config, null, 2));
    } catch (error) {
      throw new PerseusError(
        "ConfigurationError",
        "Could not save Perseus configuration.",
        {
          cause: error,
        },
      );
    }
  }
}
