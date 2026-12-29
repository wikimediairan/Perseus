// Browser serializers escape attribute ampersands. Linkedom leaves them raw,
// which changes nested HTML and JSON when Parsoid parses the result.
export function serializeParsoid(element: Element): string {
  const probe = element.ownerDocument.createElement("span");
  probe.setAttribute("title", "&");
  if (probe.outerHTML.includes("&amp;")) return element.innerHTML;

  const copy = element.cloneNode(true) as Element;
  for (const child of copy.querySelectorAll("*")) {
    for (const attr of Array.from(child.attributes)) {
      if (attr.value.includes("&")) {
        child.setAttribute(attr.name, attr.value.replaceAll("&", "&amp;"));
      }
    }
  }
  return copy.innerHTML;
}
