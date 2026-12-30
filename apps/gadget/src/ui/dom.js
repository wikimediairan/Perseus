export function make(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined && value !== null) node.textContent = String(value);
  return node;
}

export function button(label, action, className, key, disabled) {
  const node = make("button", className || "perseus-button", label);
  node.type = "button";
  if (key) node.dataset.focus = key;
  node.disabled = Boolean(disabled);
  node.addEventListener("click", action);
  return node;
}
