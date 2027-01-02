import "./guided.css";
function el<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  text = "",
  cls = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  host.append(node);
  return node;
}
function button(host: HTMLElement, name: string, click: () => void) {
  const b = el(host, "button", name);
  b.type = "button";
  b.onclick = click;
  return b;
}
// Packages own the draft schema, validation and page projection.
export function characterGuide<T>(
  label: string,
  title: string,
  storage: string,
  current: () => T,
  onSelect: (name: string) => void,
) {
  const dialog = el(document.body, "dialog", "", "five guide");
  dialog.ariaLabel = label;
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  const header = el(dialog, "header");
  el(header, "h2", title);
  const notice = el(header, "small");
  notice.role = "status";
  const layout = el(dialog, "div", "", "guideBody"),
    steps = el(layout, "div", "", "guideSteps"),
    preview = el(layout, "aside");
  const jumps = el(layout, "div", "", "stepLinks");
  layout.prepend(jumps);
  const footer = el(dialog, "footer");
  const error = el(footer, "small");
  error.role = "alert";
  function save() {
    try {
      sessionStorage.setItem(storage, JSON.stringify(current()));
      notice.textContent = "Draft saved in this tab";
      return true;
    } catch {
      notice.textContent = "Draft storage unavailable";
      return false;
    }
  }
  function clear() {
    try {
      sessionStorage.removeItem(storage);
    } catch {}
  }
  function restore(accept: (value: T) => boolean): T | undefined {
    try {
      const value = JSON.parse(sessionStorage.getItem(storage) ?? "null");
      if (value && accept(value)) {
        notice.textContent = "Draft restored";
        return value;
      }
    } catch {}
  }
  const groups = new Map<string, HTMLDetailsElement>();
  const tabs = new Map<string, HTMLButtonElement>();
  function activate(name: string, reset = true) {
    if (!groups.has(name)) name = groups.keys().next().value ?? name;

    for (const [key, panel] of groups) {
      panel.hidden = key !== name;
      const tab = tabs.get(key)!;
      tab.setAttribute("aria-pressed", String(key === name));
    }
    onSelect(name);
    if (reset) {
      steps.scrollTop = 0;
      save();
      tabs.get(name)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  function group(name: string, summary: string) {
    const panel = el(steps, "details");
    panel.open = true;
    groups.set(name, panel);
    const tab = button(jumps, name, () => activate(name));
    tabs.set(name, tab);
    const head = el(panel, "summary");
    head.tabIndex = -1;
    head.onclick = (e) => e.preventDefault();
    el(head, "strong", name);
    el(head, "span", summary);
    return el(panel, "div", "", "stepBody");
  }
  button(footer, "Discard", () => {
    clear();
    dialog.close();
  });
  button(footer, "Save draft & close", () => {
    if (save()) dialog.close();
  });
  function reviewLink(host: HTMLElement, step: string, description: string) {
    return button(host, description + " →", () => activate(step));
  }
  return {
    reviewLink,
    dialog,
    notice,
    steps,
    preview,
    jumps,
    footer,
    error,
    groups,
    tabs,
    activate,
    group,
    save,
    clear,
    restore,
  };
}
