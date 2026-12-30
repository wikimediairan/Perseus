import assert from "node:assert/strict";
import test from "node:test";
import { apiBase } from "../src/api.js";
import {
  safeEquivalentUrl,
  sameSource,
  sourceWikiFromHost,
} from "../src/wiki.js";

test("source wiki detection matches backend source site codes", () => {
  assert.equal(sourceWikiFromHost("en.wikipedia.org"), "enwiki");
  assert.equal(sourceWikiFromHost("en.m.wikipedia.org"), "enwiki");
  assert.equal(sourceWikiFromHost("be-tarask.wikipedia.org"), "be-taraskwiki");
  assert.equal(sourceWikiFromHost("fa.wikipedia.org"), null);
  assert.equal(sourceWikiFromHost("tg.wikipedia.org"), null);
  assert.equal(sourceWikiFromHost("commons.wikimedia.org"), null);
});

test("restore compares canonical source identity without relying on title spelling", () => {
  const job = {
    source: {
      wiki: "enwiki",
      title: "Test Article",
      pageId: 42,
    },
  };
  assert.equal(sameSource(job, "enwiki", "Test_Article", 42), true);
  assert.equal(sameSource(job, "enwiki", "Other title", 42), true);
  assert.equal(sameSource(job, "dewiki", "Test Article", 42), false);
  assert.equal(sameSource(job, "enwiki", "Test Article", 43), false);
});

test("API base is an HTTPS origin, not an arbitrary path", () => {
  assert.equal(
    apiBase("https://perseus.toolforge.org"),
    "https://perseus.toolforge.org",
  );
  assert.throws(() => apiBase("http://example.org"));
  assert.throws(() => apiBase("https://example.org/path"));
  assert.throws(() => apiBase("https://user:pass@example.org"));
});

test("target equivalent links remain on the selected Wikipedia", () => {
  assert.equal(
    safeEquivalentUrl("https://fa.wikipedia.org/wiki/نمونه", "fa"),
    "https://fa.wikipedia.org/wiki/%D9%86%D9%85%D9%88%D9%86%D9%87",
  );
  assert.equal(safeEquivalentUrl("javascript:alert(1)", "fa"), null);
  assert.equal(
    safeEquivalentUrl("https://tg.wikipedia.org/wiki/Test", "fa"),
    null,
  );
});
