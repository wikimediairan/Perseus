import type { CitationRegistry } from "../../ir/citation.js";
import type { PlaceholderSpan } from "../../ir/IntermediateRepresentation.js";

function assertDefined<T>(value: T | undefined, message: string): T {
  if (value === undefined) {
    throw new Error(message);
  }
  return value;
}

const TRANSPARENT_INLINE_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "cite",
  "em",
  "i",
  "q",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
]);

const CITATION_MARKER_SELECTOR = '[typeof~="mw:Extension/ref"]';

function openToken(id: number): string {
  return `\u27EA${id}\u27EB`;
}

function closeToken(id: number): string {
  return `\u27EA/${id}\u27EB`;
}

function soloToken(id: number): string {
  return `\u27EA*${id}\u27EB`;
}

function isCitationMarker(el: Element): boolean {
  return el.matches?.(CITATION_MARKER_SELECTOR) ?? false;
}

function isBareExternalLink(el: Element): boolean {
  if (el.tagName.toLowerCase() !== "a") return false;

  const rel = el.getAttribute("rel") ?? "";
  if (!rel.split(/\s+/).includes("mw:ExtLink")) return false;

  const href = (el.getAttribute("href") ?? "").trim();
  const text = (el.textContent ?? "").trim();
  return href !== "" && href === text;
}

function isTransclusion(el: Element): boolean {
  const typeofAttr = el.getAttribute("typeof") || "";
  return typeofAttr.split(/\s+/).some((t) => t.startsWith("mw:Transclusion"));
}

export function flattenToPlaceholderText(
  root: Element,
  registry: CitationRegistry,
): { text: string; placeholders: PlaceholderSpan[] } {
  const placeholders: PlaceholderSpan[] = [];
  const grouped = new Set<Element>();
  const templateIds = new Set(
    Array.from(
      root.querySelectorAll('[typeof~="mw:Transclusion"][about]'),
      (el) => el.getAttribute("about"),
    ),
  );
  let nextId = 1;
  let text = "";

  function walk(node: Node): void {
    if (node.nodeType === node.TEXT_NODE) {
      text += node.textContent ?? "";
      return;
    }

    if (node.nodeType === node.COMMENT_NODE) {
      const id = nextId++;
      placeholders.push({
        id,
        tag: "#comment",
        verbatimHtml: `<!--${node.textContent ?? ""}-->`,
      });
      text += soloToken(id);
      return;
    }

    if (node.nodeType !== node.ELEMENT_NODE) {
      return;
    }

    const el = node as Element;
    if (grouped.has(el)) return;
    const tag = el.tagName.toLowerCase();

    if (isCitationMarker(el)) {
      const id = nextId++;
      const citationId = registry.findReferenceIdByElement(el);

      if (citationId === undefined) {
        registry.warnings.push({
          kind: "unsupported-structure",
          message:
            "A citation marker was found during translation extraction but is not in the registry; preserving it as-is.",
        });
      }

      placeholders.push({ id, tag, element: el, citationId });
      text += soloToken(id);
      return;
    }

    // Opaque children must occupy a slot even when their rendered text is empty.
    // Their DOM, including data-mw, stays outside the translation request.
    if (
      isBareExternalLink(el) ||
      isTransclusion(el) ||
      templateIds.has(el.getAttribute("about")) ||
      !TRANSPARENT_INLINE_TAGS.has(tag) ||
      (el.hasAttribute("typeof") &&
        /mw:(?:Extension\/|Entity\b)/.test(el.getAttribute("typeof") ?? ""))
    ) {
      const id = nextId++;
      const about = el.getAttribute("about");
      const siblings: Element[] = [];
      if (about && templateIds.has(about)) {
        let next = el.nextElementSibling;
        while (next?.getAttribute("about") === about) {
          siblings.push(next);
          grouped.add(next);
          next = next.nextElementSibling;
        }
      }
      placeholders.push({ id, tag, element: el, verbatim: true, siblings });
      text += soloToken(id);
      return;
    }

    const id = nextId++;
    placeholders.push({ id, tag, element: el });

    text += openToken(id);

    for (const child of el.childNodes) {
      walk(child);
    }

    text += closeToken(id);
  }

  for (const child of root.childNodes) {
    walk(child);
  }

  return { text: text.trim(), placeholders };
}

// Build nodes directly. Re-parsing outerHTML decodes the entities inside
// data-mw a second time and can turn a populated citation into invalid JSON.
export function reconstructFragment(
  document: Document,
  translatedText: string,
  placeholders: PlaceholderSpan[],
  registry: CitationRegistry,
  moveOpaque = false,
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const spans = new Map(placeholders.map((span) => [span.id, span]));
  const parents: (Element | DocumentFragment)[] = [fragment];
  const current = () => assertDefined(parents.at(-1), "Unbalanced placeholder");
  let offset = 0;
  for (const match of translatedText.matchAll(/⟪([*/]?)(\d+)⟫/g)) {
    current().appendChild(
      document.createTextNode(translatedText.slice(offset, match.index)),
    );
    offset = match.index + match[0].length;
    const span = assertDefined(
      spans.get(Number(match[2])),
      "Unknown placeholder",
    );
    if (match[1] === "/") {
      parents.pop();
      continue;
    }
    if (span.verbatimHtml !== undefined) {
      current().appendChild(
        document.createComment(span.verbatimHtml.slice(4, -3)),
      );
      continue;
    }
    const source = assertDefined(span.element, "Missing source element");
    if (
      span.citationId &&
      registry.getReferenceHtml(span.citationId, source) !== source.outerHTML
    ) {
      throw new Error("Citation changed before reconstruction");
    }
    const opaque = match[1] === "*";
    const clone =
      opaque && moveOpaque ? source : (source.cloneNode(opaque) as Element);
    current().appendChild(clone);
    for (const sibling of span.siblings ?? []) {
      current().appendChild(moveOpaque ? sibling : sibling.cloneNode(true));
    }
    if (!opaque) parents.push(clone);
  }
  current().appendChild(document.createTextNode(translatedText.slice(offset)));
  return fragment;
}

export function reconstructHtmlFromPlaceholders(
  translatedText: string,
  placeholders: PlaceholderSpan[],
  registry: CitationRegistry,
): string {
  const document =
    placeholders.find((span) => span.element)?.element?.ownerDocument ??
    new DOMParser().parseFromString("<html></html>", "text/html");
  const container = document.createElement("div");
  container.appendChild(
    reconstructFragment(document, translatedText, placeholders, registry),
  );
  return container.innerHTML;
}
