import { segmentProblem } from "@perseus/core";
import { DOMParser } from "linkedom";
import type {
  ChunkPlan,
  TargetWikiCode,
  TranslatedChunkRecord,
} from "../domain/types.js";
import { ApiError } from "../util/errors.js";

const REF_SELECTOR = '[typeof~="mw:Extension/ref"]';
const REFERENCE_LIST_TEMPLATES: Record<TargetWikiCode, ReadonlySet<string>> = {
  fa: new Set(["پانویس"]),
  tg: new Set(),
};

function normalizeTemplate(name: string): string {
  return name
    .replace(/^template\s*:/i, "")
    .replaceAll("_", " ")
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/g, " ");
}

export function countGeneratedReferenceLists(
  wikitext: string,
  targetWiki: TargetWikiCode,
): number {
  const output = wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<nowiki\b[^>]*>[\s\S]*?<\/nowiki\s*>/gi, "")
    .replace(/<pre\b[^>]*>[\s\S]*?<\/pre\s*>/gi, "");
  let count = (output.match(/<references\b/gi) ?? []).length;
  const supportedTemplates = REFERENCE_LIST_TEMPLATES[targetWiki];

  for (const match of output.matchAll(
    /\{\{\s*(?:subst\s*:\s*)?([^{}|\n]+)/gi,
  )) {
    const name = match[1];
    if (name && supportedTemplates.has(normalizeTemplate(name))) count++;
  }

  return count;
}

export function hasGeneratedReferenceList(
  wikitext: string,
  targetWiki: TargetWikiCode,
): boolean {
  return countGeneratedReferenceLists(wikitext, targetWiki) > 0;
}

function normalizedWords(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function occurrences(haystack: string, needle: string): number {
  let count = 0;
  let start = 0;
  for (;;) {
    const index = haystack.indexOf(needle, start);
    if (index < 0) return count;
    count++;
    start = index + needle.length;
  }
}

interface ReferenceKindCounts {
  definitions: number;
  usages: number;
}

interface ReferenceInventory extends ReferenceKindCounts {
  total: number;
  anonymousDefinitions: number;
  unknown: number;
  byName: Map<string, ReferenceKindCounts>;
  malformed: boolean;
  bodies: Map<string, string[]>;
}

function emptyReferenceInventory(): ReferenceInventory {
  return {
    total: 0,
    definitions: 0,
    usages: 0,
    anonymousDefinitions: 0,
    unknown: 0,
    byName: new Map(),
    malformed: false,
    bodies: new Map(),
  };
}

function decodeReferenceAttribute(value: string): string {
  return value.replace(
    /&(?:#(\d+)|#x([\da-f]+)|amp|quot|apos|lt|gt);/gi,
    (entity, decimal: string | undefined, hex: string | undefined) => {
      const numeric = decimal
        ? Number.parseInt(decimal, 10)
        : hex
          ? Number.parseInt(hex, 16)
          : null;
      if (numeric !== null) {
        return numeric <= 0x10ffff ? String.fromCodePoint(numeric) : entity;
      }
      switch (entity.toLowerCase()) {
        case "&amp;":
          return "&";
        case "&quot;":
          return '"';
        case "&apos;":
          return "'";
        case "&lt;":
          return "<";
        case "&gt;":
          return ">";
        default:
          return entity;
      }
    },
  );
}

function referenceKey(name: string, group: string | null): string {
  return JSON.stringify([
    decodeReferenceAttribute(group ?? ""),
    decodeReferenceAttribute(name),
  ]);
}

function incrementNamedReference(
  inventory: ReferenceInventory,
  name: string,
  group: string | null,
  kind: keyof ReferenceKindCounts,
): void {
  const key = referenceKey(name, group);
  const counts = inventory.byName.get(key) ?? { definitions: 0, usages: 0 };
  counts[kind]++;
  inventory.byName.set(key, counts);
}

function sourceReferenceInventory(
  root: Element,
  outsideTemplate: (element: Element) => boolean,
): ReferenceInventory {
  const inventory = emptyReferenceInventory();

  for (const element of Array.from(root.querySelectorAll(REF_SELECTOR)).filter(
    outsideTemplate,
  )) {
    inventory.total++;
    const raw = element.getAttribute("data-mw");
    if (!raw) {
      inventory.unknown++;
      continue;
    }

    let data: {
      attrs?: { name?: unknown; group?: unknown };
      body?: { html?: unknown; id?: unknown };
    };
    try {
      data = JSON.parse(raw) as typeof data;
    } catch {
      inventory.unknown++;
      continue;
    }

    const name = typeof data.attrs?.name === "string" ? data.attrs.name : null;
    const group =
      typeof data.attrs?.group === "string" ? data.attrs.group : null;
    const isDefinition =
      typeof data.body?.html === "string" || typeof data.body?.id === "string";

    if (isDefinition) {
      const body =
        typeof data.body?.html === "string"
          ? data.body.html
          : root.ownerDocument.getElementById(String(data.body?.id))?.innerHTML;
      if (!body?.trim())
        throw new ApiError(
          422,
          "OUTPUT_STRUCTURE_LOSS",
          "A source citation has no usable body.",
        );
      const key = referenceKey(name ?? "", group);
      const definitions = inventory.bodies.get(key) ?? [];
      definitions.push(body);
      inventory.bodies.set(key, definitions);
      inventory.definitions++;
      if (name === null) {
        inventory.anonymousDefinitions++;
      } else {
        incrementNamedReference(inventory, name, group, "definitions");
      }
    } else if (name !== null) {
      inventory.usages++;
      incrementNamedReference(inventory, name, group, "usages");
    } else {
      inventory.unknown++;
    }
  }

  return inventory;
}

function wikitextAttribute(
  attributes: string,
  attributeName: string,
): string | null {
  const match = attributes.match(
    new RegExp(
      `(?:^|\\s)${attributeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>]+))`,
      "i",
    ),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

function generatedReferenceInventory(wikitext: string): ReferenceInventory {
  const inventory = emptyReferenceInventory();
  const openingTag = /<ref\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;

  let end = 0;
  for (const match of wikitext.matchAll(openingTag)) {
    const fullTag = match[0];
    // The slash belongs to the tag, even for an unquoted name or group.
    const attributes = (match[1] ?? "").replace(/\/\s*$/, "");
    const name = wikitextAttribute(attributes, "name");
    const group = wikitextAttribute(attributes, "group");
    const isUsage = /\/\s*>$/.test(fullTag);
    if (match.index < end) inventory.malformed = true;

    inventory.total++;
    if (isUsage) {
      if (name === null) {
        inventory.unknown++;
        inventory.malformed = true;
      } else {
        inventory.usages++;
        incrementNamedReference(inventory, name, group, "usages");
      }
    } else {
      const start = match.index + fullTag.length;
      const closing = /<\/ref\s*>/i.exec(wikitext.slice(start));
      const body = closing ? wikitext.slice(start, start + closing.index) : "";
      if (!body.replace(/<!--[\s\S]*?-->/g, "").trim())
        inventory.malformed = true;
      end = start + (closing?.index ?? 0);
      const key = referenceKey(name ?? "", group);
      const definitions = inventory.bodies.get(key) ?? [];
      definitions.push(body);
      inventory.bodies.set(key, definitions);
      inventory.definitions++;
      if (name === null) {
        inventory.anonymousDefinitions++;
      } else {
        incrementNamedReference(inventory, name, group, "definitions");
      }
    }
  }

  const closingTags = (wikitext.match(/<\/ref\s*>/gi) ?? []).length;
  inventory.malformed ||= closingTags !== inventory.definitions;
  return inventory;
}

// Parsoid may serialize a body.id as a reuse when the list is outside
// the selection. Only restore bodies that were present in the saved DOM.
export function inlineSourceReferences(root: Element, source: Element): void {
  const bodies = new Map<string, string>();
  for (const ref of source.querySelectorAll(REF_SELECTOR)) {
    const data = readCitation(ref);
    if (!data?.body) continue;
    const html =
      data.body.html ??
      (data.body.id &&
        source.ownerDocument.getElementById(data.body.id)?.innerHTML);
    if (html?.trim() && data.body.id) bodies.set(data.body.id, html);
  }
  for (const ref of root.querySelectorAll(REF_SELECTOR)) {
    const data = readCitation(ref);
    if (!data?.body?.id) continue;
    const html = bodies.get(data.body.id);
    if (!html) continue;
    data.body = { html };
    ref.setAttribute("data-mw", JSON.stringify(data));
  }
}

function readCitation(
  ref: Element,
): { body?: { id?: string; html?: string } } | null {
  try {
    return JSON.parse(ref.getAttribute("data-mw") ?? "null");
  } catch {
    return null;
  }
}

function assertReferencesPreserved(
  source: ReferenceInventory,
  generated: ReferenceInventory,
): void {
  const diagnostic = {
    source: {
      total: source.total,
      definitions: source.definitions,
      usages: source.usages,
      anonymousDefinitions: source.anonymousDefinitions,
      unknown: source.unknown,
    },
    generated: {
      total: generated.total,
      definitions: generated.definitions,
      usages: generated.usages,
      anonymousDefinitions: generated.anonymousDefinitions,
      unknown: generated.unknown,
      malformed: generated.malformed,
    },
  };

  if (
    [...generated.byName.values()].some((ref) => ref.usages && !ref.definitions)
  ) {
    throw new ApiError(
      422,
      "OUTPUT_STRUCTURE_LOSS",
      "The generated wikitext omitted refs or contains an undefined named reference.",
    );
  }

  if (generated.malformed || source.unknown) {
    throw new ApiError(
      422,
      "OUTPUT_STRUCTURE_LOSS",
      "The generated wikitext contains malformed refs.",
      diagnostic,
    );
  }

  if (
    generated.total < source.total ||
    generated.definitions < source.definitions ||
    generated.usages < source.usages ||
    generated.anonymousDefinitions < source.anonymousDefinitions
  ) {
    throw new ApiError(
      422,
      "OUTPUT_STRUCTURE_LOSS",
      "The generated wikitext omitted refs.",
      diagnostic,
    );
  }

  for (const [key, expected] of source.byName) {
    const actual = generated.byName.get(key);
    if (
      (actual?.definitions ?? 0) < expected.definitions ||
      (actual?.usages ?? 0) < expected.usages
    ) {
      throw new ApiError(
        422,
        "OUTPUT_STRUCTURE_LOSS",
        "The generated wikitext omitted refs.",
        diagnostic,
      );
    }
  }
  for (const [key, definitions] of source.bodies) {
    const candidates = [...(generated.bodies.get(key) ?? [])];
    for (const body of definitions) {
      const index = candidates.findIndex((candidate) =>
        preservesCitation(body, candidate),
      );
      if (index < 0)
        throw new ApiError(
          422,
          "OUTPUT_STRUCTURE_LOSS",
          "The generated wikitext changed a citation body.",
        );
      candidates.splice(index, 1);
    }
  }
}

function preservesCitation(html: string, wikitext: string): boolean {
  const fragment = new DOMParser().parseFromString(
    `<div id="body">${html}</div>`,
    "text/html",
  );
  const body = fragment.getElementById("body");
  if (!body) return false;
  const output = normalizedWords(
    wikitext.replace(/&(?:nbsp|ndash|mdash);|&#160;|&#xA0;/gi, " "),
  );
  let hasTemplate = false;
  for (const el of body.querySelectorAll('[typeof~="mw:Transclusion"]')) {
    const raw = el.getAttribute("data-mw");
    if (!raw) return false;
    let data: {
      parts?: {
        template?: {
          target?: { wt?: string };
          params?: Record<string, { wt?: string }>;
        };
      }[];
    };
    try {
      data = JSON.parse(raw);
    } catch {
      return false;
    }
    for (const { template } of data.parts ?? []) {
      if (!template?.target?.wt) continue;
      hasTemplate = true;
      const name = normalizedWords(template.target.wt);
      if (!output.includes(name)) return false;
      for (const [key, param] of Object.entries(template.params ?? {})) {
        if (
          /(?:url|doi|isbn|issn|pmid|access-date|archive-date)$/i.test(key) &&
          param.wt?.trim() &&
          !wikitext.includes(param.wt.trim())
        )
          return false;
        const value = normalizedWords(
          (param.wt ?? "").replace(
            /&(?:nbsp|ndash|mdash);|&#160;|&#xA0;/gi,
            " ",
          ),
        );
        if (value && !output.includes(value)) return false;
      }
    }
  }
  if (hasTemplate) return true;
  for (const a of body.querySelectorAll('a[rel~="mw:ExtLink"][href]')) {
    if (!wikitext.includes(a.getAttribute("href") ?? "")) return false;
  }
  for (const el of body.querySelectorAll("style,link,script")) el.remove();
  const plain = normalizedWords(body.textContent ?? "");
  const rendered = wikitext
    .replace(/<[^>]*>/g, "")
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1")
    .replace(/\[https?:\/\/[^\s\]]+\s+([^\]]+)\]/g, "$1")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ");
  return !!plain && normalizedWords(rendered).includes(plain);
}

export function validateOutputCoverage(
  wikitext: string,
  translations: TranslatedChunkRecord[],
): void {
  const actual = ` ${normalizedWords(wikitext)} `;
  const expected = new Map<string, number>();

  for (const chunk of translations) {
    for (const unit of chunk.units) {
      const pieces = unit.translatedText.split(/⟪(?:\*|\/)?\d+⟫/g);
      for (const piece of pieces) {
        const normalized = normalizedWords(piece);
        if ([...normalized].length < 2) continue;
        const phrase = ` ${normalized} `;
        expected.set(phrase, (expected.get(phrase) ?? 0) + 1);
      }
    }
  }

  for (const [phrase, count] of expected) {
    if (occurrences(actual, phrase) < count) {
      throw new ApiError(
        422,
        "OUTPUT_CONTENT_LOSS",
        "The generated wikitext omitted translated content.",
      );
    }
  }
}

/** Checks for wholesale structural loss in Parsoid's final serialization. */
export function validateGeneratedStructure(
  root: Element,
  wikitext: string,
  targetWiki: TargetWikiCode,
  requireReferencesList = false,
): void {
  const templateIds = new Set(
    Array.from(
      root.querySelectorAll('[typeof~="mw:Transclusion"][about]'),
      (el) => el.getAttribute("about"),
    ),
  );
  const outsideTemplate = (element: Element): boolean => {
    for (
      let el: Element | null = element;
      el && el !== root;
      el = el.parentElement
    ) {
      if (
        el.matches('[typeof~="mw:Transclusion"]') ||
        templateIds.has(el.getAttribute("about"))
      )
        return false;
    }
    return true;
  };
  const count = (selector: string): number =>
    Array.from(root.querySelectorAll(selector)).filter(outsideTemplate).length;
  const sourceRefs = sourceReferenceInventory(root, outsideTemplate);
  const source = {
    referenceLists: Array.from(
      root.querySelectorAll('[typeof~="mw:Extension/references"]'),
    ).filter(
      (el) =>
        outsideTemplate(el) &&
        (!el.hasAttribute("data-mw") ||
          !!el.querySelector(".mw-reference-text")),
    ).length,
    tables: count("table"),
    templates: Array.from(
      root.querySelectorAll('[typeof~="mw:Transclusion"]'),
    ).filter((el) => outsideTemplate(el.parentElement ?? root)).length,
    links: count('a[rel~="mw:WikiLink"]'),
  };
  const output = wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(nowiki|pre)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const headingLevels = Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6"))
    .filter(outsideTemplate)
    .map((h) => Number(h.tagName.slice(1)));
  const actualLevels = Array.from(
    output
      .replace(/<nowiki\b[^>]*>[\s\S]*?<\/nowiki\s*>/gi, "")
      .matchAll(/^(={1,6})(?![=]).+?\1[ \t]*$/gm),
    (m) => m[1]?.length,
  );
  if (headingLevels.some((level, i) => actualLevels[i] !== level)) {
    throw new ApiError(
      422,
      "OUTPUT_STRUCTURE_LOSS",
      "The generated wikitext lost the heading hierarchy.",
    );
  }
  const generatedRefs = generatedReferenceInventory(output);
  const generated = {
    referenceLists: countGeneratedReferenceLists(output, targetWiki),
    tables: (output.match(/\{\||<table\b/gi) ?? []).length,
    templates: Math.max(
      0,
      (output.match(/\{\{/g) ?? []).length - (targetWiki === "fa" ? 1 : 0),
    ),
    links:
      (output.match(/\[\[/g) ?? []).length +
      (targetWiki === "fa"
        ? (output.match(/\{\{\s*پم\s*\|/g) ?? []).length
        : 0),
  };
  assertReferencesPreserved(sourceRefs, generatedRefs);

  const requiredReferenceLists = Math.max(
    source.referenceLists,
    requireReferencesList ? 1 : 0,
  );
  if (generated.referenceLists < requiredReferenceLists) {
    throw new ApiError(
      422,
      "OUTPUT_STRUCTURE_LOSS",
      "The generated wikitext omitted a references list.",
    );
  }

  for (const kind of ["tables", "templates", "links"] as const) {
    if (generated[kind] < source[kind]) {
      throw new ApiError(
        422,
        "OUTPUT_STRUCTURE_LOSS",
        `The generated wikitext omitted ${kind}.`,
      );
    }
  }

  const normalizeLink = (target: string) =>
    target.replaceAll("_", " ").trim().normalize("NFC");
  const links = new Map<string, number>();
  for (const [, target] of output.matchAll(/\[\[([^|\]]+)(?:\||\]\])/g)) {
    if (!target) continue;
    const key = normalizeLink(target);
    links.set(key, (links.get(key) ?? 0) + 1);
  }
  for (const link of root.querySelectorAll('a[rel~="mw:WikiLink"][href]')) {
    if (
      !outsideTemplate(link) ||
      link.closest(
        '[typeof~="mw:Extension/ref"],[typeof~="mw:Extension/references"]',
      )
    )
      continue;
    const href = link.getAttribute("href") ?? "";
    if (!href.startsWith("./")) continue;
    const key = normalizeLink(decodeURIComponent(href.slice(2)));
    const count = links.get(key) ?? 0;
    if (!count)
      throw new ApiError(
        422,
        "OUTPUT_STRUCTURE_LOSS",
        "The generated wikitext changed a protected link target.",
      );
    links.set(key, count - 1);
  }

  const expectedTemplates = new Map<string, number>();
  for (const element of root.querySelectorAll('[typeof*="mw:Transclusion"]')) {
    if (!outsideTemplate(element.parentElement ?? root)) continue;
    const raw = element.getAttribute("data-mw");
    if (!raw) continue;
    let data: { parts?: { template?: { target?: { wt?: string } } }[] };
    try {
      data = JSON.parse(raw);
    } catch {
      throw new ApiError(
        422,
        "OUTPUT_STRUCTURE_LOSS",
        "Invalid protected template metadata.",
      );
    }
    for (const part of data.parts ?? []) {
      const name = part.template?.target?.wt;
      if (!name) continue;
      const key = normalizeTemplate(name);
      expectedTemplates.set(key, (expectedTemplates.get(key) ?? 0) + 1);
    }
  }
  if (expectedTemplates.size > 0) {
    const actualTemplates = new Map<string, number>();
    for (const match of output.matchAll(
      /\{\{\s*(?:subst\s*:\s*)?([^{}|\n]+)/gi,
    )) {
      const name = match[1];
      if (!name) continue;
      const key = normalizeTemplate(name);
      actualTemplates.set(key, (actualTemplates.get(key) ?? 0) + 1);
    }
    for (const [name, needed] of expectedTemplates) {
      if ((actualTemplates.get(name) ?? 0) < needed) {
        throw new ApiError(
          422,
          "OUTPUT_STRUCTURE_LOSS",
          "The generated wikitext omitted a protected template.",
        );
      }
    }
  }
}

export function validateTranslatedChunk(
  chunk: ChunkPlan,
  translated: TranslatedChunkRecord,
): TranslatedChunkRecord {
  if (translated.id !== chunk.id) {
    throw new ApiError(
      422,
      "TRANSLATION_INVALID",
      "The translator returned a different chunk id.",
      { expected: chunk.id, received: translated.id },
    );
  }

  if (translated.units.length !== chunk.units.length) {
    throw new ApiError(
      422,
      "TRANSLATION_INVALID",
      "The translator returned an incomplete chunk.",
      {
        expectedUnits: chunk.units.length,
        receivedUnits: translated.units.length,
      },
    );
  }

  const byNodeId = new Map(translated.units.map((unit) => [unit.nodeId, unit]));

  for (const sourceUnit of chunk.units) {
    const unit = byNodeId.get(sourceUnit.nodeId);
    if (!unit) {
      throw new ApiError(
        422,
        "TRANSLATION_INVALID",
        `The translator omitted unit ${sourceUnit.nodeId}.`,
        { nodeId: sourceUnit.nodeId },
      );
    }

    if (unit.sourceText !== sourceUnit.sourceText) {
      throw new ApiError(
        422,
        "TRANSLATION_STALE",
        `The translated unit ${sourceUnit.nodeId} does not match the source text.`,
        { nodeId: sourceUnit.nodeId },
      );
    }

    const problem = segmentProblem(sourceUnit.sourceText, unit.translatedText);
    if (problem)
      throw new ApiError(
        422,
        "TRANSLATION_INVALID",
        `Translated unit ${unit.nodeId}: ${problem}`,
        { nodeId: unit.nodeId },
      );
  }

  for (const unit of translated.units) {
    if (!chunk.units.some((source) => source.nodeId === unit.nodeId)) {
      throw new ApiError(
        422,
        "TRANSLATION_INVALID",
        `The translator returned an unknown unit ${unit.nodeId}.`,
        { nodeId: unit.nodeId },
      );
    }
  }

  return translated;
}

export function validateFinalWikitext(
  wikitext: string,
  translations: TranslatedChunkRecord[] = [],
): string {
  if (!wikitext.trim()) {
    throw new ApiError(422, "OUTPUT_EMPTY", "The generated wikitext is empty.");
  }

  if (/⟪|⟫/.test(wikitext)) {
    throw new ApiError(
      422,
      "OUTPUT_PROTOCOL_LEAK",
      "The generated wikitext contains an internal Perseus marker.",
    );
  }

  if (/\[\[PERSEUS\b|\[\[SEGMENT\b/i.test(wikitext)) {
    throw new ApiError(
      422,
      "OUTPUT_PROTOCOL_LEAK",
      "The generated wikitext contains a Perseus protocol marker.",
    );
  }

  validateOutputCoverage(wikitext, translations);
  return wikitext;
}
