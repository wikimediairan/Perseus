import {
  buildIRFromParsoidRoot,
  type Chunk,
  createProvider,
  DefaultPromptManager,
  DomMerger,
  getModelProfile,
  getTargetWiki,
  type IntermediateRepresentation,
  isWikimediaProvider,
  LLMTranslator,
  type Logger,
  SizeBoundedChunker,
  type TranslatedChunk,
  WIKIMEDIA_MODELS,
  WikidataLinkResolver,
  WikipediaExtractor,
  WikipediaWikitextGenerator,
} from "@perseus/core";
import type { AppConfig } from "../config.js";
import type {
  SectionSelection,
  TargetWikiCode,
  TranslatedChunkRecord,
} from "../domain/types.js";
import { ApiError } from "../util/errors.js";
import { selectSections } from "./sections.js";
import {
  hasGeneratedReferenceList,
  inlineSourceReferences,
  validateGeneratedStructure,
} from "./validate.js";

export interface PreparedArticle {
  ir: IntermediateRepresentation;
  chunks: Chunk[];
  warnings: string[];
  needsReferencesList: boolean;
}

export async function prepareSelectedArticle(
  config: AppConfig,
  sourceHtml: string,
  sourceTitle: string,
  sourceDomain: string,
  targetWiki: TargetWikiCode,
  selection: SectionSelection,
  logger: Logger,
): Promise<PreparedArticle> {
  const article = await planSelectedArticle(
    config,
    sourceHtml,
    sourceTitle,
    sourceDomain,
    selection,
    logger,
  );
  // Link resolution only updates targets, never the text sent to the model.
  await new WikidataLinkResolver(getTargetWiki(targetWiki), logger).resolve(
    article.ir,
  );
  return article;
}

export async function planSelectedArticle(
  config: AppConfig,
  sourceHtml: string,
  sourceTitle: string,
  sourceDomain: string,
  selection: SectionSelection,
  logger: Logger,
): Promise<PreparedArticle> {
  const selected = selectSections(sourceHtml, selection);
  const ir = buildIRFromParsoidRoot(
    selected.root,
    sourceTitle,
    logger,
    sourceDomain,
  );

  const worklist = await new WikipediaExtractor().extract(ir);
  const chunks = await new SizeBoundedChunker().chunk(worklist);

  if (chunks.length === 0) {
    throw new ApiError(
      422,
      "NO_TRANSLATABLE_CONTENT",
      "The selected sections contain no translatable prose.",
    );
  }

  if (chunks.length > config.maxChunks) {
    throw new ApiError(
      413,
      "TOO_MANY_CHUNKS",
      `This selection needs ${chunks.length} chunks; the current limit is ${config.maxChunks}. Select fewer sections.`,
      { chunks: chunks.length, limit: config.maxChunks },
    );
  }

  return {
    ir,
    chunks,
    warnings: selected.warnings,
    needsReferencesList: selected.needsReferencesList,
  };
}

export function assertModelAllowed(
  config: AppConfig,
  targetWiki?: TargetWikiCode,
) {
  if (!(WIKIMEDIA_MODELS as readonly string[]).includes(config.model)) {
    throw new ApiError(
      500,
      "MODEL_NOT_ALLOWED",
      `The configured model "${config.model}" is not in the Perseus allow-list.`,
    );
  }
  if (targetWiki) {
    const profile = getModelProfile(config.model);
    if (profile && !profile.supportedTargetWikis.includes(targetWiki)) {
      throw new ApiError(
        422,
        "MODEL_NOT_ALLOWED",
        `The configured model "${config.model}" does not document support for target wiki "${targetWiki}".`,
      );
    }
  }
}
export function createTranslator(
  config: AppConfig,
  targetWiki: TargetWikiCode,
  logger: Logger,
): LLMTranslator {
  assertModelAllowed(config, targetWiki);
  const provider = createProvider({
    kind: "openrouter",
    model: config.model,
    apiKey: config.openRouterApiKey,
  });

  if (isWikimediaProvider(provider)) {
    throw new ApiError(
      500,
      "PROVIDER_CONFIGURATION_ERROR",
      "The Toolforge backend requires a text provider, not the Wikimedia proxy provider.",
    );
  }

  return new LLMTranslator(
    provider,
    new DefaultPromptManager(),
    getTargetWiki(targetWiki),
    logger,
    undefined,
    config.model,
  );
}

export async function assemble(
  ir: IntermediateRepresentation,
  chunks: Chunk[],
  translations: TranslatedChunkRecord[],
  targetWiki: TargetWikiCode,
  logger: Logger,
  needsReferencesList: boolean,
  recovery?: { source?: Element; onCandidate?: (text: string) => void },
): Promise<string> {
  const byId = new Map(translations.map((item) => [item.id, item]));
  const ordered: TranslatedChunk[] = [];

  for (const chunk of chunks) {
    const translated = byId.get(chunk.id);
    if (!translated) {
      throw new ApiError(
        409,
        "TRANSLATION_INCOMPLETE",
        `Chunk ${chunk.id} has no successful translation.`,
      );
    }
    ordered.push({
      id: translated.id,
      units: translated.units,
      usage: translated.usage,
    });
  }

  const merger = new DomMerger(logger);
  let current = ir;
  for (const chunk of ordered) {
    current = await merger.merge(current, [chunk]);
  }

  const generator = new WikipediaWikitextGenerator();

  const generatedRoot =
    current.structure.document.getElementById("perseus-root");
  if (!generatedRoot) {
    throw new ApiError(
      422,
      "OUTPUT_STRUCTURE_LOSS",
      "The generated article lost its document root.",
    );
  }
  if (recovery?.source) inlineSourceReferences(generatedRoot, recovery.source);
  let wikitext = await generator.generate(current, getTargetWiki(targetWiki));
  if (needsReferencesList && !hasGeneratedReferenceList(wikitext, targetWiki)) {
    const list = targetWiki === "fa" ? "{{پانویس}}" : "<references />";
    wikitext += hasReferencesSection(wikitext)
      ? `\n${list}`
      : targetWiki === "fa"
        ? `\n\n== منابع ==\n${list}`
        : `\n\n== Сарчашмаҳо ==\n${list}`;
  }

  recovery?.onCandidate?.(wikitext);
  validateGeneratedStructure(
    generatedRoot,
    wikitext,
    targetWiki,
    needsReferencesList,
  );

  return wikitext;
}

function hasReferencesSection(wikitext: string): boolean {
  return /^==\s*(منابع|پانویس|references|notes|сарчашмаҳо|эзоҳҳо)\s*==\s*$/im.test(
    wikitext,
  );
}
