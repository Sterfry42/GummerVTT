import type { Workspace } from "./storage";
type Dock = "left" | "right" | "bottom";
export type Placement = { dock: Dock; pinned: boolean };
type PanelDefinition = {
  id: string;
  title: string;
  scope: "campaign" | "view" | "context";
  content: HTMLElement;
  onOpen?: () => void;
};

export function boardPanels(
  shell: HTMLElement,
  w: Workspace,
  definitions: PanelDefinition[],
) {
  const area = shell.querySelector<HTMLElement>(".playfield")!;
  const row = document.createElement("div");
  row.className = "boardRow";
  area.before(row);
  const docks = {} as Record<Dock, HTMLElement>;
  for (const side of ["left", "right", "bottom"] as const) {
    const node = document.createElement("div");
    node.className = "boardDock " + side;
    docks[side] = node;
  }
  row.append(docks.left, area, docks.right);
  row.after(docks.bottom);
  const toggle = document.createElement("button");
  toggle.textContent = "Panels";
  toggle.className = "libraryToggle";
  const menu = document.createElement("div");
  menu.popover = "auto";
  menu.className = "panelMenu";
  shell.querySelector("header")!.append(toggle);
  shell.append(menu);
  toggle.popoverTargetElement = menu;
  menu.ontoggle = () => {
    if (menu.matches(":popover-open")) {
      const r = toggle.getBoundingClientRect();
      menu.style.right = Math.max(4, innerWidth - r.right) + "px";
      menu.style.top = r.bottom + "px";
    }
  };
  const controls = new Map<string, (yes: boolean, save?: boolean) => void>();
  const layout = (w.layout.panels ??= {});
  for (const def of definitions) {
    const panel = document.createElement("section");
    panel.className = "entityDrawer panel";
    panel.dataset.scope = def.scope;
    panel.dataset.panel = def.id;
    panel.ariaLabel = def.title;
    const bar = document.createElement("div");
    bar.className = "entityLine";
    const title = document.createElement("b");
    title.textContent = def.title;
    const select = document.createElement("select");
    select.ariaLabel = "Dock " + def.title;
    for (const side of Object.keys(docks)) select.add(new Option(side, side));
    const pin = document.createElement("button"),
      close = document.createElement("button"),
      item = document.createElement("button");
    item.textContent = def.title;
    menu.append(item);
    close.textContent = "×";
    close.ariaLabel = "Close " + def.title;
    bar.append(title, select, pin, close);
    panel.append(bar, def.content);
    const state = layout[def.id] ?? { dock: "right", pinned: false };
    function position() {
      select.value = state.dock;
      (docks[state.dock] ?? docks.right).append(panel);
      pin.textContent = state.pinned ? "Unpin" : "Pin";
      pin.title = "Keep " + def.title + " open across scenes";
      pin.setAttribute("aria-pressed", String(state.pinned));
    }
    function persist() {
      layout[def.id] = state;
      w.commit();
    }
    function show(yes: boolean, save = true) {
      panel.hidden = !yes;
      item.setAttribute("aria-pressed", String(yes));
      if (yes && save) {
        def.onOpen?.();
        panel.scrollIntoView({ block: "nearest" });
        window.dispatchEvent(
          new CustomEvent("workspace-panel", { detail: panel }),
        );
      }
      if (!yes && save && state.pinned) {
        state.pinned = false;
        position();
        persist();
      }
    }
    position();
    show(state.pinned, false);
    controls.set(def.id, show);
    select.onchange = () => {
      state.dock = select.value as Dock;
      position();
      persist();
    };
    pin.onclick = () => {
      state.pinned = !state.pinned;
      position();
      persist();
    };
    close.onclick = () => {
      show(false);
      toggle.focus();
    };
    panel.onkeydown = (e) => {
      if (e.key === "Escape") close.click();
    };
    item.onclick = () => {
      menu.hidePopover();
      show(panel.hidden);
    };
  }
  shell.addEventListener("open-panel", (e) =>
    controls.get((e as CustomEvent).detail)?.(true),
  );
  return { controls, menu };
}
