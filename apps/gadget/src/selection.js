function visitSections(sections, callback) {
  (sections || []).forEach((section) => {
    callback(section);
    visitSections(section.children, callback);
  });
}

export function defaultSelection(sections) {
  const selection = { lead: true, sections: {} };
  visitSections(sections, (section) => {
    selection.sections[section.id] = { selected: true, ownText: true };
  });
  return selection;
}

export function setBranch(selection, section, selected) {
  visitSections([section], (node) => {
    selection.sections[node.id] = { selected: selected, ownText: selected };
  });
  return selection;
}

export function setOwnText(selection, section, selected) {
  const current = selection.sections[section.id] || {
    selected: false,
    ownText: false,
  };
  selection.sections[section.id] = {
    selected: selected ? true : current.selected,
    ownText: selected,
  };
  return selection;
}

export function branchState(selection, section) {
  const current = selection.sections[section.id] || {
    selected: false,
    ownText: false,
  };
  const own = current.selected && (!section.hasOwnText || current.ownText);
  const childStates = (section.children || []).map((child) =>
    branchState(selection, child),
  );
  const all = own && childStates.every((state) => state.all);
  const some = own || childStates.some((state) => state.some);
  return { all: all, some: some };
}

export function hasSelectedContent(selection, sections) {
  if (selection.lead) return true;
  let found = false;
  visitSections(sections, (section) => {
    const item = selection.sections[section.id];
    if (section.hasOwnText && item?.selected && item.ownText) {
      found = true;
    }
  });
  return found;
}
