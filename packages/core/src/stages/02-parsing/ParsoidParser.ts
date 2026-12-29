import {
  WIKIMEDIA_USER_AGENT,
  WIKIPEDIA_DOMAIN,
} from "../../config/constants.js";
import {
  languageCodeFromDomain,
  wikipediaDomainFromWiki,
  wikipediaWikiCodeFromDomain,
} from "../../config/wikipedia.js";
import type { CategoryNode } from "../../ir/CategoryNode.js";
import type {
  IntermediateRepresentation,
  TextNode,
} from "../../ir/IntermediateRepresentation.js";
import type { LinkNode } from "../../ir/LinkNode.js";
import type { TemplateLinkResolution } from "../../ir/wikitextLinkUtils.js";
import { stripFragment } from "../../ir/wikitextLinkUtils.js";
import { PerseusError } from "../../platform/errors/PerseusError.js";
import type { Logger } from "../../platform/logging/Logger.js";
import type { LoadedArticle } from "../01-input/InputLoader.js";
import { buildCitationRegistry } from "./citationRegistryBuilder.js";
import { flattenToPlaceholderText } from "./placeholders.js";
import { collectReferenceSectionElements } from "./referenceSections.js";
import { extractTemplateParameterUnits } from "./templateParameters.js";

export interface Parser {
  parse(article: LoadedArticle): Promise<IntermediateRepresentation>;
}

const TRANSLATABLE_BLOCK_SELECTOR =
  "p, li, dd, dt, th, td, h1, h2, h3, h4, h5, h6, blockquote, figcaption";

function isInsideProtectedRegion(el: Element): boolean {
  let node: null | Element = el;

  while (node) {
    const typeofAttr = node.getAttribute("typeof") || "";

    if (
      typeofAttr
        .split(/\s+/)
        .some(
          (t) =>
            t.startsWith("mw:Transclusion") || t.startsWith("mw:Extension/ref"),
        )
    ) {
      return true;
    }

    node = node.parentElement;
  }

  return false;
}

async function fetchParsoidHtml(
  rawWikitext: string,
  sourceTitle: string,
  domain: string = WIKIPEDIA_DOMAIN,
): Promise<string> {
  const title = encodeURIComponent(sourceTitle || "Untitled");
  const endpoint = `https://${domain}/api/rest_v1/transform/wikitext/to/html/${title}`;

  let response: Response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": WIKIMEDIA_USER_AGENT,
      },
      body: new URLSearchParams({
        wikitext: rawWikitext,
        body_only: "true",
      }).toString(),
    });
  } catch (error) {
    throw new PerseusError(
      "ParsingError",
      "Could not reach the Parsoid parsing service.",
      {
        stage: "parse-with-parsoid",
        cause: error,
        context: { retryable: true },
      },
    );
  }

  if (!response.ok) {
    throw new PerseusError(
      "ParsingError",
      `Parsoid parsing failed (HTTP ${response.status}). The article may contain markup Parsoid could not process.`,
      { stage: "parse-with-parsoid", context: { status: response.status } },
    );
  }

  return response.text();
}

export async function fetchRevisionHtml(
  revisionId: number,
  domain: string = WIKIPEDIA_DOMAIN,
): Promise<string> {
  const endpoint = `https://${domain}/w/rest.php/v1/revision/${revisionId}/html`;

  let response: Response;

  try {
    response = await fetch(endpoint, {
      headers: { "User-Agent": WIKIMEDIA_USER_AGENT },
    });
  } catch (error) {
    throw new PerseusError(
      "ParsingError",
      "Could not reach Wikipedia to load the saved revision.",
      {
        stage: "parse-with-parsoid",
        cause: error,
        context: { retryable: true },
      },
    );
  }

  if (response.status === 404) {
    throw new PerseusError(
      "ParsingError",
      `Wikipedia revision ${revisionId} could not be found. It may have been deleted or oversighted.`,
      { stage: "parse-with-parsoid" },
    );
  }

  if (!response.ok) {
    const upstreamMessage = await response
      .text()
      .then((text) => text.slice(0, 300))
      .catch(() => undefined);

    throw new PerseusError(
      "ParsingError",
      `Failed to load revision ${revisionId} (HTTP ${response.status}).`,
      {
        stage: "parse-with-parsoid",
        context: {
          status: response.status,
          retryable: response.status === 429 || response.status >= 500,
          ...(upstreamMessage ? { upstreamMessage } : {}),
        },
      },
    );
  }

  const fullHtml = await response.text();
  const document = new DOMParser().parseFromString(fullHtml, "text/html");
  return document.body ? document.body.innerHTML : fullHtml;
}

export function buildIRFromParsoidHtml(
  html: string,
  sourceTitle: string,
  logger?: Logger,
  sourceDomain: string = WIKIPEDIA_DOMAIN,
): IntermediateRepresentation {
  const document = new DOMParser().parseFromString(
    `<div id="perseus-root">${html}</div>`,
    "text/html",
  );
  const root = document.getElementById("perseus-root");

  if (!root) {
    throw new PerseusError(
      "ParsingError",
      "Parsoid returned content that could not be parsed as HTML.",
      {
        stage: "parse-with-parsoid",
      },
    );
  }

  return buildIRFromParsoidRoot(root, sourceTitle, logger, sourceDomain);
}

/**
 * Builds the IR from an already parsed Parsoid root. Callers such as the
 * gadget backend prune the source DOM before translation and use this to
 * avoid serializing and re-parsing HTML (which can damage attribute escaping
 * in URLs and citation metadata).
 */
export function buildIRFromParsoidRoot(
  root: Element,
  sourceTitle: string,
  logger?: Logger,
  sourceDomain: string = WIKIPEDIA_DOMAIN,
): IntermediateRepresentation {
  const document = root.ownerDocument;

  if (!document) {
    throw new PerseusError(
      "ParsingError",
      "Parsoid root has no owning document.",
      {
        stage: "parse-with-parsoid",
      },
    );
  }

  let linkIdCounter = 0;
  let textIdCounter = 0;
  let categoryIdCounter = 0;

  const links: LinkNode[] = [];
  const categories: CategoryNode[] = [];
  const textNodes: TextNode[] = [];
  const nodeElements = new Map<string, Element>();
  const placeholdersMap = new Map<
    string,
    ReturnType<typeof flattenToPlaceholderText>["placeholders"]
  >();
  const linkElements = new Map<string, Element>();
  const categoryElements = new Map<string, Element>();

  const citations = buildCitationRegistry(root);

  if (logger) {
    citations.flushWarningsTo(logger);
  }

  const referenceSectionElements = collectReferenceSectionElements(
    root,
    languageCodeFromDomain(sourceDomain),
  );
  // Parsoid may render one template as several siblings with a shared
  // about ID. Only the data-mw parameters are authoritative for that group.
  const templateIds = new Set(
    Array.from(
      root.querySelectorAll('[typeof~="mw:Transclusion"][about]'),
      (el) => el.getAttribute("about"),
    ),
  );
  for (const el of root.querySelectorAll("[about]")) {
    if (!templateIds.has(el.getAttribute("about"))) continue;
    for (const child of el.querySelectorAll("*"))
      referenceSectionElements.add(child);
  }

  for (const a of root.querySelectorAll('a[rel~="mw:WikiLink"]')) {
    if (isInsideProtectedRegion(a) || referenceSectionElements.has(a)) {
      continue;
    }

    const href = a.getAttribute("href") ?? "";
    const decodedHref = decodeURIComponent(href.replace(/^\.\//, ""));

    const { title: originalTarget, fragment } = stripFragment(decodedHref);
    if (!originalTarget) {
      continue;
    }

    const id = `link-${++linkIdCounter}`;
    links.push({
      id,
      originalTarget,
      fragment,
      resolvedTarget: null,
      label: a.textContent ?? originalTarget,
    });
    linkElements.set(id, a);
  }

  for (const link of root.querySelectorAll(
    'link[rel~="mw:PageProp/Category"]',
  )) {
    if (isInsideProtectedRegion(link) || referenceSectionElements.has(link)) {
      continue;
    }

    const href = link.getAttribute("href") ?? "";
    const { title: target } = stripFragment(
      decodeURIComponent(href.replace(/^\.\//, "")),
    );
    const originalPageTitle = target.replaceAll("_", " ").trim();
    const namespaceSeparator = originalPageTitle.indexOf(":");
    const withoutNamespace =
      namespaceSeparator === -1
        ? originalPageTitle
        : originalPageTitle.slice(namespaceSeparator + 1).trim();

    if (!withoutNamespace) {
      continue;
    }

    const id = `category-${++categoryIdCounter}`;
    categories.push({
      id,
      originalTarget: withoutNamespace,
      originalPageTitle,
      resolvedTarget: null,
    });
    categoryElements.set(id, link);
  }

  for (const block of root.querySelectorAll(TRANSLATABLE_BLOCK_SELECTOR)) {
    if (isInsideProtectedRegion(block) || referenceSectionElements.has(block)) {
      continue;
    }

    if (block.querySelector(TRANSLATABLE_BLOCK_SELECTOR)) {
      continue;
    }

    const { text, placeholders } = flattenToPlaceholderText(block, citations);
    if (!text.replace(/⟪[*/]?\d+⟫/g, "").trim()) {
      continue;
    }

    const id = `text-${++textIdCounter}`;
    textNodes.push({ id, text });
    nodeElements.set(id, block);
    placeholdersMap.set(id, placeholders);
  }

  const templateLinkResolutions = new Map<string, TemplateLinkResolution>();

  const templateExtraction = extractTemplateParameterUnits(
    root,
    textIdCounter,
    referenceSectionElements,
    templateLinkResolutions,
  );
  textIdCounter = templateExtraction.nextTextIdCounter;
  for (const node of templateExtraction.result.textNodes) {
    textNodes.push(node);
  }
  for (const [id, element] of templateExtraction.result.nodeElements) {
    nodeElements.set(id, element);
  }

  return {
    sourceTitle,
    sourceWiki: wikipediaWikiCodeFromDomain(sourceDomain),
    sourceDomain,
    links,
    categories,
    textNodes,
    citations,
    structure: {
      document,
      nodeElements,
      placeholders: placeholdersMap,
      linkElements,
      categoryElements,
      templateParamWriters: templateExtraction.result.templateParamWriters,

      templateLinkTargets: templateExtraction.result.linkTargets,
      templateLinkResolutions,
    },
  };
}

export class WikipediaParsoidParser implements Parser {
  constructor(private readonly logger?: Logger) {}

  async parse(article: LoadedArticle): Promise<IntermediateRepresentation> {
    const domain = wikipediaDomainFromWiki(article.revision.wiki);
    const html = await fetchParsoidHtml(
      article.rawWikitext,
      article.sourceTitle,
      domain,
    );
    return buildIRFromParsoidHtml(
      html,
      article.sourceTitle,
      this.logger,
      domain,
    );
  }
}
