import assert from "node:assert/strict";
import test from "node:test";
import { Gadget } from "../src/controller.js";
import {
  canStart,
  clearEstimate,
  fetchEstimate,
  quotaBlocked,
  syncEstimate,
} from "../src/estimates.js";
import { estimateAdvice, quotaMessage } from "../src/i18n/format.js";
import { startJob } from "../src/jobs.js";
import { defaultSelection, setOwnText } from "../src/selection.js";

test("quota distinguishes a hold from spending and handles the service limit", () => {
  const view = {
    limit: 100,
    available: 30,
    spent: 50,
    reserved: 20,
    serviceAvailable: true,
    resetsAt: "2026-03-04T00:00:00Z",
  };
  assert.match(
    quotaMessage(view),
    /۳۰ توکن در دسترس، ۲۰ توکن رزروشده و ۵۰ توکن مصرف/,
  );
  assert.equal(quotaBlocked(view), false);
  assert.equal(quotaBlocked({ ...view, available: 0 }), true);
  assert.equal(quotaBlocked({ ...view, serviceAvailable: false }), true);
  assert.equal(quotaBlocked(null), false);
});

function estimatePanel() {
  const panel = new Gadget({
    location: { hostname: "en.wikipedia.org" },
    mw: { config: { get: () => null } },
  });
  return Object.assign(panel, {
    token: "test",
    open: true,
    wiki: "enwiki",
    target: "fa",
    inspectedTarget: "fa",
    source: {
      eligible: true,
      page: { title: "Example", revisionId: 100 },
      sections: [{ id: "sec-1", hasOwnText: true }],
    },
    selection: defaultSelection([{ id: "sec-1" }]),
    preview: null,
    render() {},
  });
}

test("a stale estimate never enables start or overwrites the new balance", async () => {
  const panel = estimatePanel();
  const replies = [];
  panel.api = {
    request: () => new Promise((resolve) => replies.push(resolve)),
  };
  syncEstimate(panel);
  const previous = panel.preview;
  const first = fetchEstimate(panel, previous);
  panel.selection.lead = false;
  syncEstimate(panel);
  assert.equal(previous.controller.signal.aborted, true);
  assert.equal(canStart(panel), false);
  const second = fetchEstimate(panel, panel.preview);
  const response = {
    targetWiki: "fa",
    revisionId: 100,
    estimate: { status: "fits" },
    quota: { available: 2000, serviceAvailable: true },
  };
  replies[1](response);
  await second;
  assert.equal(canStart(panel), true);
  replies[0]({
    ...response,
    quota: { available: 0 },
    estimate: { status: "blocked" },
  });
  await first;
  assert.equal(panel.quota.available, 2000);
  assert.equal(canStart(panel), true);
  setOwnText(panel.selection, panel.source.sections[0], false);
  assert.equal(canStart(panel), false);
  clearEstimate(panel);
});

test("incomplete or blocked estimates cannot start and risks require explicit consent", async () => {
  const panel = estimatePanel();
  syncEstimate(panel);
  assert.equal(canStart(panel), false);
  panel.preview.estimate = {
    status: "blocked",
    blockedBy: "TOKEN_QUOTA_EXHAUSTED",
    largestHold: 5100,
  };
  assert.equal(canStart(panel), false);
  assert.match(estimateAdvice(panel.preview.estimate), /۵٬۱۰۰/);
  panel.preview.estimate = { status: "risk", shortfall: 200 };
  let message;
  panel.win = {
    confirm: (text) => {
      message = text;
      return false;
    },
  };
  await startJob(panel);
  assert.match(message, /۲۰۰/);
  assert.equal(canStart(panel), true);
  panel.target = "tg";
  syncEstimate(panel);
  assert.equal(panel.preview, null);
});
