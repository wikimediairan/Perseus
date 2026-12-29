import { citationKey } from "../ir/citation.js";
import { serializeParsoid } from "./serializeParsoid.js";

export interface SectionNode {
  id: string;
  title: string;
  level: number;
  parentId: string | null;
  hasOwnText: boolean;
  children: SectionNode[];
}

export interface SectionSelection {
  lead: boolean;
  sections: Record<string, { selected: boolean; ownText: boolean }>;
}

export class SectionSelectionError extends Error {
  constructor(
    readonly code:
      | "SELECTION_MISMATCH"
      | "EMPTY_SELECTION"
      | "SOURCE_REFERENCE_INVALID",
    message: string,
  ) {
    super(message);
  }
}

const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";
const REF_SELECTOR = '[typeof~="mw:Extension/ref"]';

export interface SectionBuildResult {
  tree: SectionNode[];
  flat: SectionNode[];
  hasOwnText: Record<string, boolean>;
  blocksBySection: Map<string | null, Element[]>;
  headingIds: Map<Element, string>;
}

export interface SelectedHtml {
  html: string;
  root: Element;
  document: Document;
  tree: SectionNode[];
  warnings: string[];
  needsReferencesList: boolean;
}

function isHeading(element: Element): boolean {
  return /^H[1-6]$/.test(element.tagName);
}

function hasMeaningfulContent(element: Element): boolean {
  const text = (element.textContent ?? "").trim();
  if (/\p{L}/u.test(text)) return true;
  return Boolean(
    element.matches(
      'table, figure, img, [typeof*="mw:Transclusion"], [typeof*="mw:Extension/references"]',
    ),
  );
}

export function buildSectionsFromRoot(root: Element): SectionBuildResult {
  const headingElements = [...root.querySelectorAll(HEADING_SELECTOR)];
  const nodesByElement = new Map<Element, SectionNode>();
  const headingIds = new Map<Element, string>();
  const flat: SectionNode[] = [];
  const roots: SectionNode[] = [];
  const stack: SectionNode[] = [];

  headingElements.forEach((element, index) => {
    const level = Number(element.tagName.slice(1));
    const node: SectionNode = {
      id: `sec-${index + 1}`,
      title: (element.textContent ?? "").trim(),
      level,
      parentId: null,
      hasOwnText: false,
      children: [],
    };

    for (;;) {
      const top = stack[stack.length - 1];
      if (!top || top.level < level) break;
      stack.pop();
    }

    const parent = stack[stack.length - 1] ?? null;
    if (parent) {
      node.parentId = parent.id;
      parent.children.push(node);
    } else {
      roots.push(node);
    }

    stack.push(node);
    nodesByElement.set(element, node);
    headingIds.set(element, node.id);
    flat.push(node);
  });

  const blocksBySection = new Map<string | null, Element[]>();

  const addBlock = (sectionId: string | null, element: Element): void => {
    const list = blocksBySection.get(sectionId) ?? [];
    list.push(element);
    blocksBySection.set(sectionId, list);
  };

  let currentSection: string | null = null;

  const visit = (parent: Element): void => {
    for (const child of Array.from(parent.children)) {
      if (isHeading(child)) {
        const node = nodesByElement.get(child);
        currentSection = node?.id ?? currentSection;
        continue;
      }

      if (child.querySelector(HEADING_SELECTOR)) {
        const previous = currentSection;
        visit(child);
        currentSection = previous;
        continue;
      }

      addBlock(currentSection, child);
    }
  };

  visit(root);

  const hasOwnText: Record<string, boolean> = {};
  for (const node of flat) {
    const blocks = blocksBySection.get(node.id) ?? [];
    hasOwnText[node.id] = blocks.some(hasMeaningfulContent);
    node.hasOwnText = hasOwnText[node.id] ?? false;
  }

  return { tree: roots, flat, hasOwnText, blocksBySection, headingIds };
}

function parseDataMw(element: Element): {
  attrs?: { name?: string; group?: string };
  body?: { html?: string; id?: string };
} | null {
  const raw = element.getAttribute("data-mw");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as {
      attrs?: { name?: string; group?: string };
      body?: { html?: string; id?: string };
    };
  } catch {
    return null;
  }
}

function refKey(ref: Element): string | null {
  const attrs = parseDataMw(ref)?.attrs;
  return typeof attrs?.name === "string"
    ? citationKey(attrs.name, attrs.group)
    : null;
}

// Resolve dependencies against the full DOM. Promote a retained use to a
// definition instead of keeping the paragraph that originally defined it.
function preserveReferences(
  root: Element,
  keptBlocks: Set<Element>,
  retainedHeadings: Set<Element>,
  assigned: Set<Element>,
) {
  const definitions = new Map<string, Element>();
  const kept: Element[] = [];
  const defined = new Set<string>();
  const retained = (element: Element) => {
    for (
      let cursor: Element | null = element;
      cursor;
      cursor = cursor.parentElement
    ) {
      if (keptBlocks.has(cursor) || retainedHeadings.has(cursor)) return true;
    }
    return false;
  };
  const invalid = () =>
    new SectionSelectionError(
      "SOURCE_REFERENCE_INVALID",
      "A selected reference has no usable definition. Check the source article.",
    );
  for (const ref of root.querySelectorAll(REF_SELECTOR)) {
    const key = refKey(ref);
    const body = parseDataMw(ref)?.body;
    const selected = retained(ref);
    if (selected) kept.push(ref);
    if (key && (typeof body?.html === "string" || body?.id)) {
      if (!definitions.has(key) || selected) definitions.set(key, ref);
      if (selected) defined.add(key);
    }
  }

  let recovered = false;
  // Parsoid serializes a template's expanded HTML from its original
  // parameters. A marker inside an infobox cannot carry a new definition.
  const templateIds = new Set(
    Array.from(
      root.querySelectorAll('[typeof~="mw:Transclusion"][about]'),
      (el) => el.getAttribute("about"),
    ),
  );
  const insideTemplate = (ref: Element) => {
    for (let el = ref.parentElement; el && el !== root; el = el.parentElement) {
      if (
        el.matches('[typeof~="mw:Transclusion"]') ||
        templateIds.has(el.getAttribute("about"))
      )
        return true;
    }
    return false;
  };
  const standalone = new Set(
    kept.filter((ref) => !insideTemplate(ref)).map(refKey),
  );
  for (const ref of kept) {
    const data = parseDataMw(ref);
    if (!data) throw invalid();
    const key = refKey(ref);
    if (!data.body?.id && typeof data.body?.html !== "string") {
      if (!key) throw invalid();
      if (defined.has(key)) continue;
      if (standalone.has(key) && insideTemplate(ref)) continue;
      const definition = definitions.get(key);
      if (definition) {
        data.body = parseDataMw(definition)?.body;
      } else {
        // List-defined references have no defining sup. Follow the actual
        // footnote link, rather than guessing an ID from the citation name.
        const href = ref.querySelector("a[href]")?.getAttribute("href");
        const noteId = href?.split("#")[1];
        if (!noteId?.startsWith("cite_note-")) throw invalid();
        const note = root.ownerDocument.getElementById(noteId);
        const body = note?.querySelector(".mw-reference-text");
        if (
          !body?.id ||
          !root.contains(body) ||
          !body.closest('[typeof~="mw:Extension/references"]')
        )
          throw invalid();
        data.body = { id: body.id };
      }
      defined.add(key);
      recovered = true;
    }
    if (data.body?.id) {
      const body = root.ownerDocument.getElementById(data.body.id);
      if (!body || !root.contains(body) || !body.innerHTML.trim())
        throw invalid();
      if (!retained(body)) {
        const list = body.closest('[typeof~="mw:Extension/references"]');
        if (list && assigned.has(list)) {
          keptBlocks.add(list);
        }
        if (!retained(body)) data.body = { html: serializeParsoid(body) };
        recovered = true;
      }
    }
    if (!data.body?.id && !data.body?.html?.trim()) throw invalid();
    ref.setAttribute("data-mw", JSON.stringify(data));
  }
  return { hasRefs: kept.length > 0, recovered };
}

/** Mutates a fresh Parsoid root after indexing references across the whole article. */
export function selectSectionsFromRoot(
  root: Element,
  selection: SectionSelection,
): SelectedHtml {
  const document = root.ownerDocument;
  const built = buildSectionsFromRoot(root);
  const byId = new Map(built.flat.map((section) => [section.id, section]));

  for (const id of Object.keys(selection.sections)) {
    if (!byId.has(id)) {
      throw new SectionSelectionError(
        "SELECTION_MISMATCH",
        "The article structure changed. Reload the page and select the sections again.",
      );
    }
  }

  const selected: Record<string, boolean> = {};
  const ownText: Record<string, boolean> = {};

  for (const section of built.flat) {
    selected[section.id] = selection.sections[section.id]?.selected ?? true;
    ownText[section.id] = selection.sections[section.id]?.ownText ?? true;
  }

  const descendantSelected = new Map<string, boolean>();
  for (const section of [...built.flat].reverse()) {
    descendantSelected.set(
      section.id,
      section.children.some(
        (child) =>
          selected[child.id] === true ||
          descendantSelected.get(child.id) === true,
      ),
    );
  }

  const keepHeading = (id: string): boolean =>
    selected[id] === true || descendantSelected.get(id) === true;

  const keptBlocks = new Set<Element>();
  const leadBlocks = built.blocksBySection.get(null) ?? [];
  if (selection.lead) {
    for (const block of leadBlocks) keptBlocks.add(block);
  }

  for (const section of built.flat) {
    if (selected[section.id] && ownText[section.id]) {
      for (const block of built.blocksBySection.get(section.id) ?? []) {
        keptBlocks.add(block);
      }
    }
  }

  const warnings: string[] = [];
  const retainedHeadings = new Set(
    [...built.headingIds]
      .filter(([, id]) => keepHeading(id))
      .map(([heading]) => heading),
  );
  const { hasRefs, recovered } = preserveReferences(
    root,
    keptBlocks,
    retainedHeadings,
    new Set([...built.blocksBySection.values()].flat()),
  );
  if (recovered) warnings.push("منابع لازم از بخش‌های حذف‌شده بازیابی شدند.");

  for (const blocks of built.blocksBySection.values()) {
    for (const block of blocks) {
      if (!keptBlocks.has(block)) block.remove();
    }
  }

  for (const heading of Array.from(root.querySelectorAll(HEADING_SELECTOR))) {
    const id = built.headingIds.get(heading);
    if (id && !keepHeading(id)) heading.remove();
  }

  // Remove section wrappers that became empty after pruning.
  for (const section of Array.from(root.querySelectorAll("section"))) {
    if (
      (section.textContent ?? "").trim() === "" &&
      section.querySelector(
        'img, table, figure, [typeof*="mw:Extension/references"], [typeof*="mw:Transclusion"]',
      ) === null
    ) {
      section.remove();
    }
  }

  const htmlAfter = serializeParsoid(root).trim();
  if (!htmlAfter) {
    throw new SectionSelectionError(
      "EMPTY_SELECTION",
      "No content is selected. Select at least one section or the lead.",
    );
  }

  return {
    html: htmlAfter,
    root,
    document,
    tree: built.tree,
    warnings,
    needsReferencesList:
      hasRefs && !root.querySelector('[typeof~="mw:Extension/references"]'),
  };
}
