import {
  buildSectionsFromRoot,
  type SectionBuildResult,
  type SectionSelection,
  SectionSelectionError,
  selectSectionsFromRoot,
} from "@perseus/core";
import { DOMParser } from "linkedom";
import { ApiError } from "../util/errors.js";

export type { SectionBuildResult };

export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(
    `<div id="perseus-root">${html}</div>`,
    "text/html",
  ) as unknown as Document;
}

function parseRoot(html: string) {
  const document = parseHtml(html);
  const root = document.getElementById("perseus-root");
  if (!root) {
    throw new ApiError(
      502,
      "SOURCE_HTML_INVALID",
      "The source HTML could not be parsed.",
    );
  }
  return root;
}

export function buildSections(html: string): SectionBuildResult {
  return buildSectionsFromRoot(parseRoot(html));
}

export function selectSections(html: string, selection: SectionSelection) {
  try {
    return selectSectionsFromRoot(parseRoot(html), selection);
  } catch (error) {
    if (!(error instanceof SectionSelectionError)) throw error;
    throw new ApiError(
      error.code === "SELECTION_MISMATCH" ? 409 : 422,
      error.code,
      error.message,
    );
  }
}
