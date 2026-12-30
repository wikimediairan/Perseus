import assert from "node:assert/strict";

import test from "node:test";
import {
  branchState,
  defaultSelection,
  hasSelectedContent,
  setBranch,
  setOwnText,
} from "../src/selection.js";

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
