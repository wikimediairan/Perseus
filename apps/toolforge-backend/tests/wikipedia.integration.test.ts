import "../src/runtime/dom.js";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../src/config.js";
import { assemble, planSelectedArticle } from "../src/perseus/flow.js";
import { buildSections, parseHtml } from "../src/perseus/sections.js";
import { validateFinalWikitext } from "../src/perseus/validate.js";
import { JobLogger } from "../src/util/jobLogger.js";

// These are public, pinned revisions. This opt-in suite performs read-only
// Wikimedia transformations with identity translations and no model calls.
const revisions = [
  ["Milli-", 1361371143],
  ["Bicycle", 1391606886],
  ["Cyan", 1393178374],
  ["Hectare", 1384764951],
] as const;

describe.runIf(process.env.PERSEUS_LIVE_WIKIPEDIA === "1")(
  "Wikipedia structural round trips",
  () => {
    it.each(revisions)(
      "preserves the lead and full article of %s",
      async (title, revision) => {
        const domain = "en.wikipedia.org";
        const response = await fetch(
          `https://${domain}/w/rest.php/v1/revision/${revision}/html`,
          {
            headers: {
              "User-Agent":
                "Perseus/0.2 (https://github.com/wikimediairan/Perseus)",
            },
            signal: AbortSignal.timeout(25000),
          },
        );
        expect(response.ok).toBe(true);
        const html = (await response.text()).match(
          /<body[^>]*>([\s\S]*?)<\/body>/i,
        )?.[1];
        if (!html) throw new Error("Missing Parsoid body");
        const sections = buildSections(html).flat;
        for (const leadOnly of [true, false]) {
          const selection = {
            lead: true,
            sections: leadOnly
              ? Object.fromEntries(
                  sections.map((s) => [
                    s.id,
                    { selected: false, ownText: false },
                  ]),
                )
              : {},
          };
          const logger = new JobLogger(async () => {});
          const { ir, chunks, needsReferencesList } = await planSelectedArticle(
            { maxChunks: 60 } as AppConfig,
            html,
            title,
            domain,
            selection,
            logger,
          );
          const translations = chunks.map((c) => ({
            id: c.id,
            units: c.units.map((unit) => ({
              ...unit,
              translatedText: unit.sourceText,
            })),
          }));
          const output = await assemble(
            ir,
            chunks,
            translations,
            "fa",
            logger,
            needsReferencesList,
          );
          validateFinalWikitext(output, translations);
          expect(output).not.toMatch(
            /<ref\s*\/>|<ref\b[^>]*>\s*<\/ref>|#parsoid|⟪|⟫/i,
          );
          if (title === "Milli-") {
            const original = parseHtml(html).getElementById(
              "mw-reference-text-cite_note-1",
            );
            const url = original
              ?.querySelector('a[href*="nist.gov"]')
              ?.getAttribute("href");
            expect(url).toBeTruthy();
            expect(output.match(/<ref>[\s\S]*?<\/ref>/)?.[0]).toContain(url);
            expect(output).toMatch(/<ref name="CTPM_1793">\s*\{\{cite book/i);
          }
          if (title === "Bicycle") {
            expect(output).toMatch(/<ref name="Koeppel2007"\s*\/>/);
            expect(output).toMatch(
              /<ref name="Koeppel2007">[\s\S]*?Flight of the Pigeon[\s\S]*?<\/ref>/,
            );
            expect(output).toMatch(
              /<ref name="Economist2011">[\s\S]*?economist\.com/,
            );
          }
        }
      },
      90000,
    );
  },
);
