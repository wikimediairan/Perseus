const test = require("node:test");
const assert = require("node:assert/strict");
const {
  sourceWikiFromHost,
  Gadget,
  estimateAdvice,
  deliveryMessage,
  quotaMessage,
  quotaBlocked,
  sameSource,
  defaultSelection,
  setBranch,
  setOwnText,
  branchState,
  hasSelectedContent,
  apiBase,
  safeEquivalentUrl,
} = require("../gadget.js");

const tree = [
  {
    id: "sec-1",
    title: "History",
    hasOwnText: true,
    children: [
      { id: "sec-2", title: "Early", hasOwnText: true, children: [] },
      { id: "sec-3", title: "Modern", hasOwnText: true, children: [] },
    ],
  },
  { id: "sec-4", title: "Legacy", hasOwnText: true, children: [] },
];

test("source wiki detection matches backend source site codes", () => {
  assert.equal(sourceWikiFromHost("en.wikipedia.org"), "enwiki");
  assert.equal(sourceWikiFromHost("en.m.wikipedia.org"), "enwiki");
  assert.equal(sourceWikiFromHost("be-tarask.wikipedia.org"), "be-taraskwiki");
  assert.equal(sourceWikiFromHost("fa.wikipedia.org"), null);
  assert.equal(sourceWikiFromHost("tg.wikipedia.org"), null);
  assert.equal(sourceWikiFromHost("commons.wikimedia.org"), null);
});

test("new jobs start with all sections and lead selected", () => {
  const selection = defaultSelection(tree);
  assert.equal(selection.lead, true);
  assert.deepEqual(Object.keys(selection.sections), [
    "sec-1",
    "sec-2",
    "sec-3",
    "sec-4",
  ]);
  assert.deepEqual(selection.sections["sec-1"], {
    selected: true,
    ownText: true,
  });
  assert.equal(branchState(selection, tree[0]).all, true);
});

test("toggling a parent changes its own text and descendants", () => {
  const selection = defaultSelection(tree);
  setBranch(selection, tree[0], false);
  for (const id of ["sec-1", "sec-2", "sec-3"]) {
    assert.deepEqual(selection.sections[id], {
      selected: false,
      ownText: false,
    });
  }
  assert.equal(selection.sections["sec-4"].selected, true);
  setBranch(selection, tree[0], true);
  assert.equal(branchState(selection, tree[0]).all, true);
});

test("selecting a child does not reselect the parent own text", () => {
  const selection = defaultSelection(tree);
  setBranch(selection, tree[0], false);
  setBranch(selection, tree[0].children[0], true);
  assert.deepEqual(selection.sections["sec-1"], {
    selected: false,
    ownText: false,
  });
  assert.deepEqual(branchState(selection, tree[0]), {
    all: false,
    some: true,
  });
  assert.equal(hasSelectedContent(selection, tree), true);
});

test("parent own text can be excluded while descendants remain selected", () => {
  const selection = defaultSelection(tree);
  setOwnText(selection, tree[0], false);
  assert.deepEqual(selection.sections["sec-1"], {
    selected: true,
    ownText: false,
  });
  assert.equal(selection.sections["sec-2"].selected, true);
  assert.deepEqual(branchState(selection, tree[0]), {
    all: false,
    some: true,
  });
});

test("empty content selection disables job creation", () => {
  const selection = defaultSelection(tree);
  selection.lead = false;
  tree.forEach((section) => {
    setBranch(selection, section, false);
  });
  assert.equal(hasSelectedContent(selection, tree), false);
  setBranch(selection, tree[0].children[1], true);
  assert.equal(hasSelectedContent(selection, tree), true);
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

test("partial output reports untranslated units instead of announcing full success", () => {
  const counts = { totalUnits: 80, translatedUnits: 79 };
  const partial = deliveryMessage({ outputQuality: "partial", counts });
  assert.match(partial, /ترجمه ناقص است/);
  assert.match(partial, /1 قطعه به زبان مبدأ/);
  assert.doesNotMatch(partial, /حالا نوبت/);
  assert.match(deliveryMessage({ outputQuality: "complete" }), /حالا نوبت/);
});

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
  const panel = Object.create(Gadget.prototype);
  return Object.assign(panel, {
    token: "test",
    open: true,
    wiki: "enwiki",
    target: "fa",
    inspectedTarget: "fa",
    source: {
      eligible: true,
      page: { title: "Example", revisionId: 100 },
      sections: tree,
    },
    selection: defaultSelection(tree),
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
  panel.syncEstimate();
  const previous = panel.preview;
  const first = panel.fetchEstimate(previous);
  panel.selection.lead = false;
  panel.syncEstimate();
  assert.equal(previous.controller.signal.aborted, true);
  assert.equal(panel.canStart(), false);
  const second = panel.fetchEstimate(panel.preview);
  const response = {
    targetWiki: "fa",
    revisionId: 100,
    estimate: { status: "fits" },
    quota: { available: 2000, serviceAvailable: true },
  };
  replies[1](response);
  await second;
  assert.equal(panel.canStart(), true);
  replies[0]({
    ...response,
    quota: { available: 0 },
    estimate: { status: "blocked" },
  });
  await first;
  assert.equal(panel.quota.available, 2000);
  assert.equal(panel.canStart(), true);
  setOwnText(panel.selection, tree[0], false);
  assert.equal(panel.canStart(), false);
  panel.clearEstimate();
});

test("incomplete or blocked estimates cannot start and risks require explicit consent", async () => {
  const panel = estimatePanel();
  panel.syncEstimate();
  assert.equal(panel.canStart(), false);
  panel.preview.estimate = {
    status: "blocked",
    blockedBy: "TOKEN_QUOTA_EXHAUSTED",
    largestHold: 5100,
  };
  assert.equal(panel.canStart(), false);
  assert.match(estimateAdvice(panel.preview.estimate), /۵٬۱۰۰/);
  panel.preview.estimate = { status: "risk", shortfall: 200 };
  let message;
  panel.win = {
    confirm: (text) => {
      message = text;
      return false;
    },
  };
  await panel.startJob();
  assert.match(message, /۲۰۰/);
  assert.equal(panel.canStart(), true);
  panel.target = "tg";
  panel.syncEstimate();
  assert.equal(panel.preview, null);
});
