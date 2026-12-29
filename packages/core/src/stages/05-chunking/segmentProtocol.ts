import { PerseusError } from "../../platform/errors/PerseusError.js";
import type { TranslationUsage } from "../06-translation/LLMProvider.js";
import type { Chunk } from "./Chunker.js";

export interface TranslatedUnit {
  nodeId: string;
  sourceText: string;
  translatedText: string;
}

export interface TranslatedChunk {
  id: string;
  units: TranslatedUnit[];
  usage?: TranslationUsage;
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeChunkFingerprint(chunk: Chunk): string {
  const canonical = [
    chunk.id,
    ...chunk.units.map((unit) => `${unit.nodeId}\u0001${unit.sourceText}`),
  ].join("\u0002");
  return fnv1a32(canonical).toString(16).padStart(8, "0");
}

function identityLine(chunk: Chunk): string {
  return `[[PERSEUS CHUNK ${chunk.id} ${computeChunkFingerprint(chunk)}]]`;
}

const IDENTITY_LINE_PATTERN =
  /^\[\[PERSEUS CHUNK (\S+) ([0-9a-f]{8})\]\]\s*\n?/;

export function renderChunkForTranslation(chunk: Chunk): string {
  const body = chunk.units
    .map((unit, i) => `[[SEGMENT ${i + 1}]]\n${unit.sourceText}`)
    .join("\n\n");
  return `${identityLine(chunk)}\n${body}`;
}

export function renderTranslatedChunkForEditing(
  chunk: Chunk,
  translatedByNodeId: ReadonlyMap<string, string>,
): string {
  const hasAnyTranslation = chunk.units.some((unit) =>
    translatedByNodeId.has(unit.nodeId),
  );

  if (!hasAnyTranslation) {
    return "";
  }

  const body = chunk.units
    .map(
      (unit, i) =>
        `[[SEGMENT ${i + 1}]]\n${translatedByNodeId.get(unit.nodeId) ?? unit.sourceText}`,
    )
    .join("\n\n");
  return `${identityLine(chunk)}\n${body}`;
}

const SEGMENT_PATTERN =
  /\[\[SEGMENT (\d+)\]\]\s*([\s\S]*?)(?=\[\[SEGMENT \d+\]\]|$)/g;

function parseSegmentedText(responseText: string): Map<number, string> {
  const result = new Map<number, string>();
  for (const match of responseText.matchAll(SEGMENT_PATTERN)) {
    const n = Number(match[1]);
    const text = match[2].trim();
    // A conflicting duplicate is ambiguous, even if the last copy looks valid.
    result.set(n, result.has(n) && result.get(n) !== text ? "" : text);
  }
  return result;
}

const TOKEN = /⟪(\*|\/)?(\d+)⟫/g;

function markerParents(text: string): Map<string, string | undefined> {
  const parents = new Map<string, string | undefined>();
  const stack: string[] = [];
  for (const [token, kind, id] of text.matchAll(TOKEN)) {
    if (kind === "/") stack.pop();
    else {
      parents.set(token, stack.at(-1));
      if (!kind) stack.push(id);
    }
  }
  return parents;
}

export function segmentProblem(source: string, text: string): string | null {
  if (!text.trim()) return "The segment is missing, empty or ambiguous.";
  if (/\[\[\s*(?:PERSEUS|SEGMENT)\b/i.test(text))
    return "Remove protocol markers.";
  if (/[⟪⟫]/.test(text.replace(TOKEN, "")))
    return "Malformed protected marker.";
  const required = new Map<string, number>();
  for (const [token] of source.matchAll(TOKEN)) {
    required.set(token, (required.get(token) ?? 0) + 1);
  }
  const stack: string[] = [];
  for (const [token, kind, id] of text.matchAll(TOKEN)) {
    const left = required.get(token);
    if (!left) return `Unexpected or repeated protected marker ${token}.`;
    required.set(token, left - 1);
    if (kind === "*") continue;
    if (kind === "/") {
      if (!stack.length)
        return `Invalid open/close order for protected marker ${token}.`;
      if (stack.pop() !== id)
        return `Fix crossed protected markers at ${token}.`;
    } else stack.push(id);
  }
  for (const [token, left] of required) {
    if (left) return `Missing protected marker ${token}.`;
  }
  if (stack.length) return "Unclosed protected marker.";
  const parents = markerParents(source);
  for (const [token, parent] of markerParents(text)) {
    if (parents.get(token) !== parent)
      return "Changed protected marker nesting.";
  }
  const labels = new Map(
    Array.from(text.matchAll(/⟪(\d+)⟫([^⟪]*)⟪\/\1⟫/g), ([, id, label]) => [
      id,
      label,
    ]),
  );
  for (const [, id, original] of source.matchAll(/⟪(\d+)⟫([^⟪]+)⟪\/\1⟫/g)) {
    if (/\p{L}/u.test(original) && !/\p{L}/u.test(labels.get(id) ?? "")) {
      return "Missing text inside a protected span.";
    }
  }
  return null;
}

export function validateIndividualSegmentTranslation(
  sourceText: string,
  translatedText: string,
): void {
  if (segmentProblem(sourceText, translatedText)) {
    throw new PerseusError(
      "TranslationError",
      "An individual segment response failed protocol or protected-marker validation.",
      { stage: "translation", context: { retryable: false } },
    );
  }
}

export function parseChunkTranslation(
  chunk: Chunk,
  responseText: string,
): {
  units: TranslatedUnit[];
  missingUnitIds: string[];
  rejected: Map<string, string>;
} {
  const fenced = /^\s*```[\w-]*\r?\n([\s\S]*?)\r?\n```\s*$/.exec(responseText);
  if (fenced) responseText = fenced[1];
  const identityMatch = IDENTITY_LINE_PATTERN.exec(responseText);

  if (!identityMatch) {
    throw new PerseusError(
      "ChunkIdentityError",
      "This translation is missing its chunk identity marker and cannot be safely applied. Please paste the full, unmodified translation output.",
      { stage: "translation", context: { chunkId: chunk.id } },
    );
  }

  const [, pastedChunkId, pastedFingerprint] = identityMatch;
  const expectedFingerprint = computeChunkFingerprint(chunk);

  if (pastedChunkId !== chunk.id) {
    throw new PerseusError(
      "ChunkIdentityError",
      "This translation does not belong to the selected chunk. Please paste the translation into the correct chunk.",
      {
        stage: "translation",
        context: { chunkId: chunk.id, pastedChunkId },
      },
    );
  }

  if (pastedFingerprint !== expectedFingerprint) {
    throw new PerseusError(
      "ChunkIdentityError",
      "This translation does not match the current content of this chunk (it may be from an earlier or modified version). Please paste a fresh translation of this chunk.",
      {
        stage: "translation",
        context: {
          chunkId: chunk.id,
          expectedFingerprint,
          pastedFingerprint,
        },
      },
    );
  }

  const body = responseText.slice(identityMatch[0].length);
  const parsed = parseSegmentedText(body);
  const units: TranslatedUnit[] = [];
  const rejected = new Map<string, string>();

  chunk.units.forEach((unit, index) => {
    const translated = parsed.get(index + 1);

    if (translated && !segmentProblem(unit.sourceText, translated)) {
      units.push({
        nodeId: unit.nodeId,
        sourceText: unit.sourceText,
        translatedText: translated,
      });
    } else {
      rejected.set(unit.nodeId, translated ?? "");
    }
  });

  return { units, missingUnitIds: [...rejected.keys()], rejected };
}
