import type { CategoryNode } from "./CategoryNode.js";
import type { CitationId, CitationRegistry } from "./citation.js";
import type { LinkNode } from "./LinkNode.js";
import type { TemplateLinkResolution } from "./wikitextLinkUtils.js";

export interface TextNode {
  id: string;
  text: string;
}

export interface PlaceholderSpan {
  id: number;
  tag: string;
  element?: Element;
  siblings?: Element[];
  verbatimHtml?: string;
  citationId?: CitationId;
  verbatim?: boolean;
}

export interface IRStructure {
  document: Document;
  nodeElements: Map<string, Element>;
  placeholders: Map<string, PlaceholderSpan[]>;
  linkElements: Map<string, Element>;
  categoryElements: Map<string, Element>;
  templateParamWriters: Map<string, (translatedText: string) => void>;
  templateLinkTargets: string[];
  templateLinkResolutions: Map<string, TemplateLinkResolution>;
}

export interface IntermediateRepresentation {
  sourceTitle: string;
  /**
   * Source wiki metadata. Optional so older callers/tests that construct an
   * IR directly keep working; stages fall back to English Wikipedia.
   */
  sourceWiki?: string;
  sourceDomain?: string;
  links: LinkNode[];
  categories: CategoryNode[];
  textNodes: TextNode[];
  citations: CitationRegistry;
  structure: IRStructure;
}
