import assert from "node:assert/strict";
import test from "node:test";
import {
  deliveryMessage,
  errorText,
  eventText,
  stageText,
  warningText,
} from "../src/i18n/format.js";
import { messages } from "../src/i18n/messages.js";

test("partial output reports untranslated units instead of announcing full success", () => {
  const counts = { totalUnits: 80, translatedUnits: 79 };
  const partial = deliveryMessage({ outputQuality: "partial", counts });
  assert.match(partial, /Incomplete translation/);
  assert.match(partial, /Segments still in the source language: 1\./);
  assert.doesNotMatch(partial, /Review and edit/);
  assert.match(
    deliveryMessage({ outputQuality: "complete" }),
    /Review and edit/,
  );
});

test("every English message is non-empty and formats events and warnings", () => {
  for (const key of Object.keys(messages)) {
    assert.ok(messages[key]?.trim(), key);
    assert.doesNotMatch(messages[key], /[آ-ی]/, key);
  }
  assert.match(stageText("translating"), /Translating/);
  assert.match(errorText({ code: "MODEL_UNAVAILABLE" }), /unavailable/);
  assert.equal(
    eventText({
      message: "Resolved 2/3 categories to Persian Wikipedia equivalents",
    }),
    "Categories resolved: 2/3",
  );
  assert.match(
    warningText("منابع لازم از بخش‌های حذف‌شده بازیابی شدند."),
    /recovered/,
  );
});

test("unverified and text-only drafts never use the success message", () => {
  const job = { outputQuality: "unverified", fallbackCount: 3 };
  assert.equal(deliveryMessage(job), messages.draftReview.replace("{0}", "3"));
  assert.equal(
    deliveryMessage({ ...job, textOnly: true }),
    messages.textOnlyReview.replace("{0}", "3"),
  );
  assert.equal(stageText("unverified"), messages.unverified);
});
