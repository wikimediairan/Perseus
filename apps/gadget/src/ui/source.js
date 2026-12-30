import { canStart } from "../estimates.js";
import { startJob } from "../jobs.js";
import {
  branchState,
  hasSelectedContent,
  setBranch,
  setOwnText,
} from "../selection.js";
import { canInspect, inspectSource } from "../source.js";
import { safeEquivalentUrl, TARGETS } from "../wiki.js";
import { button, make } from "./dom.js";
import { renderEstimate } from "./estimate.js";

export function renderSource(app) {
  const box = make("section", "perseus-card");
  box.append(make("h3", "", app.text("current")));
  if (!canInspect(app)) {
    box.append(make("p", "perseus-note", app.text("mainOnly")));
    return box;
  }
  const sourceTitle = make("p", "perseus-source-title", app.title);
  sourceTitle.dir = "auto";
  box.append(sourceTitle);
  if (app.sourceLoading)
    box.append(make("p", "perseus-muted", app.text("inspecting")));
  if (app.source && !app.source.eligible) {
    const reasons = {
      namespace: app.text("namespace"),
      redirect: app.text("redirect"),
      disambiguation: app.text("disambiguation"),
    };
    box.append(
      make(
        "p",
        "perseus-note",
        reasons[app.source.reason] || app.text("unsupported"),
      ),
    );
    return box;
  }
  if (!app.source || !app.selection) return box;
  box.append(make("p", "perseus-label", app.text("target")));
  const targets = make("div", "perseus-targets");
  Object.keys(TARGETS).forEach((code) => {
    const control = button(
      app.text(TARGETS[code]),
      () => {
        app.target = code;
        app.render();
        void inspectSource(app, code);
      },
      `perseus-target${app.target === code ? " is-selected" : ""}`,
      `target-${code}`,
      app.busy || Boolean(app.activeJob),
    );
    control.setAttribute("aria-pressed", String(app.target === code));
    targets.append(control);
  });
  box.append(targets);
  const equivalentUrl =
    app.target &&
    app.inspectedTarget === app.target &&
    app.source.targetEquivalent?.found &&
    safeEquivalentUrl(app.source.targetEquivalent.url, app.target);
  if (equivalentUrl) {
    const equivalent = make("p", "perseus-note");
    equivalent.append(app.text("equivalent"));
    const link = make("a", "", app.source.targetEquivalent.title);
    link.href = equivalentUrl;
    link.dir = "auto";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    equivalent.append(link);
    box.append(equivalent);
  }
  box.append(make("p", "perseus-label", app.text("sections")));
  const lead = make("label", "perseus-lead");
  const leadInput = make("input");
  leadInput.type = "checkbox";
  leadInput.checked = app.selection.lead;
  leadInput.disabled = app.busy || Boolean(app.activeJob);
  leadInput.dataset.focus = "lead";
  leadInput.addEventListener("change", () => {
    app.selection.lead = leadInput.checked;
    app.render();
  });
  lead.append(leadInput, make("span", "", app.text("lead")));
  box.append(lead);
  const tree = make("ul", "perseus-tree");
  (app.source.sections || []).forEach((section) => {
    tree.append(renderSection(app, section));
  });
  box.append(tree);
  if (app.preview) box.append(renderEstimate(app));
  if (!hasSelectedContent(app.selection, app.source.sections)) {
    box.append(make("p", "perseus-note", app.text("select")));
  }
  box.append(make("p", "perseus-muted", app.text("disclosure")));
  box.append(
    button(
      app.text("start"),
      () => void startJob(app),
      "perseus-primary perseus-start",
      "start",
      !canStart(app),
    ),
  );
  return box;
}

function renderSection(app, section) {
  const item = make("li", "perseus-section");
  const row = make("div", "perseus-section-row");
  const label = make("label", "perseus-section-label");
  const input = make("input");
  input.type = "checkbox";
  const state = branchState(app.selection, section);
  input.checked = state.all;
  input.indeterminate = state.some && !state.all;
  input.disabled = app.busy || Boolean(app.activeJob);
  input.dataset.focus = `section-${section.id}`;
  input.addEventListener("change", () => {
    setBranch(app.selection, section, input.checked);
    app.render();
  });
  const sectionTitle = make("span", "", section.title || app.text("untitled"));
  sectionTitle.dir = "auto";
  label.append(input, sectionTitle);
  row.append(label);
  if (section.hasOwnText && section.children?.length) {
    const own = make("label", "perseus-own-text");
    const ownInput = make("input");
    ownInput.type = "checkbox";
    const current = app.selection.sections[section.id];
    ownInput.checked = Boolean(current?.selected && current.ownText);
    ownInput.disabled = app.busy || Boolean(app.activeJob);
    ownInput.dataset.focus = `own-${section.id}`;
    ownInput.addEventListener("change", () => {
      setOwnText(app.selection, section, ownInput.checked);
      app.render();
    });
    own.append(ownInput, make("span", "", app.text("own")));
    row.append(own);
  }
  item.append(row);
  if (section.children?.length) {
    const children = make("ul", "perseus-tree");
    section.children.forEach((child) => {
      children.append(renderSection(app, child));
    });
    item.append(children);
  }
  return item;
}
