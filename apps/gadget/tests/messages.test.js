import assert from "node:assert/strict";
import test from "node:test";
import {
  deliveryMessage,
  errorText,
  eventText,
  stageText,
  warningText,
} from "../src/i18n/format.js";
import { catalogs } from "../src/i18n/messages.js";

test("partial output reports untranslated units instead of announcing full success", () => {
  const counts = { totalUnits: 80, translatedUnits: 79 };
  const partial = deliveryMessage({ outputQuality: "partial", counts });
  assert.match(partial, /ترجمه ناقص است/);
  assert.match(partial, /1 قطعه به زبان مبدأ/);
  assert.doesNotMatch(partial, /حالا نوبت/);
  assert.match(deliveryMessage({ outputQuality: "complete" }), /حالا نوبت/);
});

test("every message has the same placeholders in all three languages", () => {
  for (const catalog of Object.values(catalogs))
    assert.deepEqual(
      Object.keys(catalog).sort(),
      Object.keys(catalogs.en).sort(),
    );
  for (const key of Object.keys(catalogs.en)) {
    const placeholders = (value) => value.match(/\{\d+\}/g)?.sort() ?? [];
    for (const lang of ["en", "fa", "tg"]) {
      assert.ok(catalogs[lang][key]?.trim(), key);
      assert.deepEqual(
        placeholders(catalogs[lang][key]),
        placeholders(catalogs.en[key]),
        key,
      );
    }
    assert.doesNotMatch(catalogs.tg[key], /[آ-ی]/);
  }
  assert.match(stageText("translating", "tg"), /Тарҷума/);
  assert.match(errorText({ code: "MODEL_UNAVAILABLE" }, "en"), /unavailable/);
  assert.equal(
    eventText(
      { message: "Resolved 2/3 categories to Persian Wikipedia equivalents" },
      "tg",
    ),
    "Гурӯҳҳои мувофиқ: 2/3",
  );
  assert.match(
    warningText("منابع لازم از بخش‌های حذف‌شده بازیابی شدند.", "en"),
    /recovered/,
  );
});

test("unverified and text-only drafts never use the success message", () => {
  for (const lang of ["en", "fa", "tg"]) {
    const job = { outputQuality: "unverified", fallbackCount: 3 };
    assert.equal(
      deliveryMessage(job, lang),
      catalogs[lang].draftReview.replace("{0}", "3"),
    );
    assert.equal(
      deliveryMessage({ ...job, textOnly: true }, lang),
      catalogs[lang].textOnlyReview.replace("{0}", "3"),
    );
    assert.equal(stageText("unverified", lang), catalogs[lang].unverified);
  }
});
