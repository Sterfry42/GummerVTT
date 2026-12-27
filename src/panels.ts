import type { Workspace } from "./storage";
import { actionButton, contextMenu, resolve, type Action } from "./commands";

type Dock = "left" | "right" | "bottom" | "float";
export type Placement = {
  dock: Dock;
  pinned: boolean;
  open?: boolean;
  collapsed?: boolean;
  locked?: boolean;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  order?: number;
  view?: string;
};
export type PanelDefinition = {
  id: string;
  title: string;
  scope: "campaign" | "view" | "context" | "document";
  content: HTMLElement;
  defaults?: Partial<Placement>;
  onOpen?: () => void;
  onClose?: () => void;
};
export let campaignChat: PanelDefinition;
export function registerChat(def: PanelDefinition) {
  campaignChat = def;
}
export let workspacePanels: ReturnType<typeof boardPanels> | undefined;
function div(parent: HTMLElement, name: string) {
  const node = document.createElement("div");
  node.className = name;
  parent.append(node);
  return node;
}
export function boardPanels(
  shell: HTMLElement,
  w: Workspace,
  definitions: PanelDefinition[],
) {
  const notebook = shell.id === "desk";
  const area = shell.querySelector<HTMLElement>(
    notebook ? "#content" : ".playfield",
  )!;
  const row = div(shell, "boardRow");
  area.before(row);
  const left = div(row, "boardDock left");
  row.append(area);
  const right = div(row, "boardDock right");
  const bottom = div(shell, "boardDock bottom");
  row.after(bottom);
  const docks = { left, right, bottom };
  const toggle = actionButton(document.getElementById("bar")!, {
    label: "Panels",
    run: () => {},
  });
  toggle.className = "libraryToggle";
  const menu = div(shell, "panelMenu");
  menu.popover = "auto";
  toggle.popoverTargetElement = menu;
  menu.ontoggle = () => {
    if (menu.matches(":popover-open")) {
      const r = toggle.getBoundingClientRect();
      menu.style.right = Math.max(4, innerWidth - r.right) + "px";
      menu.style.top = r.bottom + "px";
    }
  };
  const layout = (w.layout.panels ??= {});
  const prefix = (w.scope ?? "local") + ":";
  const controls = new Map<string, (yes: boolean) => void>();
  const entries = new Map<
    string,
    {
      def: PanelDefinition;
      state: Placement;
      panel: HTMLElement;
      update: () => void;
      item: HTMLButtonElement;
      key: string;
    }
  >();
  const tabs = new Map<HTMLElement, HTMLElement>();
  for (const dock of Object.values(docks))
    tabs.set(dock, div(dock, "dockTabs"));
  let sequence = Object.values(layout).reduce(
    (v, p) => Math.max(v, p.order ?? 0),
    0,
  );
  function paint() {
    for (const [dock, bar] of tabs) {
      const group = [...entries.values()].filter(
        (e) =>
          e.state.open &&
          e.state.dock !== "float" &&
          docks[e.state.dock] === dock,
      );
      const active = group.reduce<(typeof group)[number] | undefined>(
        (a, b) => (!a || (b.state.order ?? 0) > (a.state.order ?? 0) ? b : a),
        undefined,
      );
      bar.replaceChildren();
      dock.hidden = !active;
      dock.classList.toggle("folded", !!active?.state.collapsed);
      if (!active) continue;
      dock.style.width =
        dock === bottom ? "" : (active.state.width ?? 328) + "px";
      dock.style.height =
        dock === bottom ? (active.state.height ?? 260) + "px" : "";
      for (const entry of group) {
        const { def, panel, state } = entry;
        if (group.length > 1 || state.collapsed) {
          const tab = actionButton(bar, {
            label: def.title,
            run: () => controls.get(def.id)!(true),
          });
          if (def.id === "chat") {
            tab.classList.add("chatToggle");
            tab.dataset.unread =
              document.getElementById("chatTab")?.dataset.unread ?? "";
          }
          tab.ariaPressed = String(active === entry && !state.collapsed);
          tab.oncontextmenu = (e) => panel.oncontextmenu?.call(panel, e);
        }
        panel.hidden = active !== entry || !!state.collapsed;
      }
    }
    for (const { state, panel, item, update } of entries.values()) {
      if (!state.open) panel.hidden = true;
      else if (state.dock === "float") panel.hidden = false;
      item.ariaPressed = String(!panel.hidden && !state.collapsed);
      if (panel.dataset.panel === "chat")
        document.getElementById("chatTab")!.ariaPressed = item.ariaPressed;
      update();
    }
  }
  function add(def: PanelDefinition) {
    const key = prefix + def.id;
    const stored: Partial<Placement> | undefined =
      layout[key] ?? layout[def.id];
    const state: Placement = {
      dock: "right",
      pinned: false,
      ...def.defaults,
      ...(stored as Partial<Placement>),
    };
    const localKey = key + "@" + w.active.id;
    const perView = def.scope === "context" || def.scope === "view";
    if (stored && !state.pinned && perView && state.view !== w.active.id) {
      const local = layout[localKey];
      state.open = !!local?.open;
      state.collapsed = local?.collapsed;
      state.order = local?.order;
    }
    if (!["left", "right", "bottom", "float"].includes(state.dock))
      state.dock = "right";
    state.open ??= state.pinned;
    const panel = document.createElement("section");
    panel.className = "entityDrawer panel";
    panel.dataset.scope = def.scope;
    panel.dataset.panel = def.id;
    panel.ariaLabel = def.title;
    const bar = div(panel, "entityLine panelHead");
    const title = document.createElement("b");
    title.textContent = def.title;
    title.tabIndex = 0;
    title.role = "button";
    title.ariaLabel = "Panel actions for " + def.title;
    title.title = "Panel actions · Drag when floating";
    title.onkeydown = (e) => {
      if (["Enter", " "].includes(e.key)) {
        e.preventDefault();
        title.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
      }
    };
    bar.append(title);
    const select = document.createElement("select");
    select.ariaLabel = "Dock " + def.title;
    for (const side of ["right", "left", "bottom", "float"])
      select.add(new Option(side[0].toUpperCase() + side.slice(1), side));
    bar.append(select);
    const save = () => {
      state.view = w.active.id;
      layout[key] = state;
      if (perView) layout[localKey] = { ...state };
      paint();
      w.commit();
    };
    function move(side: Dock) {
      if (state.locked) return;
      state.dock = side;
      state.order = ++sequence;
      state.collapsed = false;
      save();
    }
    function show(yes: boolean) {
      if (
        yes &&
        shell.clientWidth <= 840 &&
        state.dock !== "float" &&
        state.dock !== "bottom"
      ) {
        for (const other of entries.values())
          if (
            other.state.dock !== state.dock &&
            ["left", "right"].includes(other.state.dock)
          )
            other.state.collapsed = true;
      }
      state.open = yes;
      state.collapsed = false;
      state.order = ++sequence;
      if (!yes) state.pinned = false;
      save();
      if (yes) {
        def.onOpen?.();
        window.dispatchEvent(
          new CustomEvent("workspace-panel", { detail: panel }),
        );
      } else def.onClose?.();
    }
    controls.set(def.id, show);
    const item = actionButton(menu, {
      label: def.title,
      run: () => {
        menu.hidePopover();
        show(panel.hidden || !!state.collapsed);
      },
    });
    if (def.id === "chat") {
      item.classList.add("chatToggle");
      item.dataset.unread =
        document.getElementById("chatTab")?.dataset.unread ?? "";
    }
    const pin = actionButton(bar, {
      label: "Pin",
      run: () => {
        state.pinned = !state.pinned;
        save();
      },
    });
    pin.hidden = def.scope === "campaign";
    const fold = actionButton(bar, {
      label: "−",
      run: () => {
        state.collapsed = !state.collapsed;
        save();
      },
    });
    const close = actionButton(bar, {
      label: "×",
      run: () => {
        show(false);
        toggle.focus();
      },
    });
    close.ariaLabel = "Close " + def.title;
    select.onchange = () => move(select.value as Dock);
    panel.append(def.content);
    const grip = div(panel, "dockGrip");
    grip.role = "separator";
    grip.ariaLabel = "Resize " + def.title;
    grip.tabIndex = 0;
    function update() {
      const floating = state.dock === "float";
      const parent = floating ? shell : docks[state.dock as keyof typeof docks];
      if (panel.parentElement !== parent) parent.append(panel);
      panel.dataset.dock = select.value = state.dock;
      panel.classList.toggle("folded", !!state.collapsed);
      select.disabled = !!state.locked;
      grip.hidden = !!state.locked || !!state.collapsed;
      pin.textContent = state.pinned ? "Unpin" : "Pin";
      pin.ariaPressed = String(state.pinned);
      pin.title = "Keep open across scenes";
      fold.textContent = state.collapsed ? "+" : "−";
      fold.ariaLabel = (state.collapsed ? "Expand " : "Collapse ") + def.title;
      if (floating) {
        const width = Math.min(shell.clientWidth, state.width ?? 360),
          height = Math.min(
            shell.clientHeight,
            state.collapsed ? 54 : (state.height ?? 460),
          );
        Object.assign(panel.style, {
          width: width + "px",
          height: height + "px",
          left:
            Math.max(
              0,
              Math.min(
                shell.clientWidth - width,
                state.x ?? shell.clientWidth - width - 16,
              ),
            ) + "px",
          top:
            Math.max(0, Math.min(shell.clientHeight - height, state.y ?? 56)) +
            "px",
        });
      } else panel.removeAttribute("style");
    }
    panel.onkeydown = (e) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !(e.target as Element).closest(
          "input,textarea,select,[contenteditable=true]",
        )
      ) {
        e.stopPropagation();
        close.click();
      }
    };
    panel.oncontextmenu = (e) => {
      if (
        !(e.target as Element).closest(".panelHead,.dockTabs") &&
        e.target !== panel
      )
        return;
      contextMenu(
        e,
        resolve(w, { kind: "panel", id: def.id }, [
          ...(["left", "right", "bottom", "float"] as Dock[]).map((side) => ({
            label: side === "float" ? "Float" : "Dock " + side,
            enabled: () => !state.locked && state.dock !== side,
            run: () => move(side),
          })),
          {
            label: state.locked ? "Unlock placement" : "Lock placement",
            run: () => {
              state.locked = !state.locked;
              save();
            },
          },
          { label: fold.ariaLabel!, run: () => fold.click() },
          { label: "Close", run: () => close.click() },
        ]),
      );
    };
    function resize(width: number, height: number) {
      if (state.dock !== "bottom")
        state.width = Math.max(260, Math.min(shell.clientWidth, width));
      if (state.dock === "bottom" || state.dock === "float")
        state.height = Math.max(150, Math.min(shell.clientHeight, height));
    }
    grip.onkeydown = (e) => {
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      e.stopPropagation();
      resize(
        panel.offsetWidth +
          (state.dock === "right" ? -1 : 1) *
            (e.key === "ArrowLeft" ? -20 : e.key === "ArrowRight" ? 20 : 0),
        panel.offsetHeight +
          (state.dock === "bottom" ? -1 : 1) *
            (e.key === "ArrowUp" ? -20 : e.key === "ArrowDown" ? 20 : 0),
      );
      save();
    };
    for (const handle of [title, grip])
      handle.onpointerdown = (e) => {
        if (
          e.button ||
          state.locked ||
          (handle === title && state.dock !== "float")
        )
          return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const x = panel.offsetLeft,
          y = panel.offsetTop,
          width = panel.offsetWidth,
          height = panel.offsetHeight;
        const old = { ...state };
        handle.onpointermove = (m) => {
          const dx = m.clientX - e.clientX,
            dy = m.clientY - e.clientY;
          if (handle === title) {
            state.x = x + dx;
            state.y = y + dy;
          } else
            resize(
              width + (state.dock === "right" ? -dx : dx),
              height + (state.dock === "bottom" ? -dy : dy),
            );
          paint();
        };
        handle.onpointercancel = () => {
          Object.assign(state, old);
        };
        handle.onlostpointercapture = () => {
          handle.onpointermove = null;
          save();
        };
      };
    panel.addEventListener(
      "pointerdown",
      () => {
        if (state.dock === "float") {
          for (const e of entries.values()) e.panel.style.zIndex = "";
          panel.style.zIndex = "14";
        }
      },
      true,
    );
    entries.set(def.id, { def, update, panel, state, item, key });
    update();
    paint();
    return show;
  }
  function remove(id: string) {
    const e = entries.get(id);
    if (!e) return;
    e.panel.remove();
    e.item.remove();
    entries.delete(id);
    controls.delete(id);
    paint();
  }
  for (const def of [campaignChat, ...definitions]) if (def) add(def);
  requestAnimationFrame(() => {
    const log = shell.querySelector(".chatLog");
    if (log) log.scrollTop = log.scrollHeight;
  });
  const chat = document.getElementById("chatTab")!;
  chat.onclick = () => {
    const entry = entries.get("chat")!;
    controls.get("chat")!(entry.panel.hidden || !!entry.state.collapsed);
  };
  const observer = new ResizeObserver(() => {
    for (const entry of entries.values())
      if (entry.state.dock === "float") entry.update();
  });
  observer.observe(shell);
  const open = (e: Event) => controls.get((e as CustomEvent).detail)?.(true);
  shell.addEventListener("open-panel", open);
  const reset: Action = {
    label: "Reset workspace layout",
    run: () => {
      for (const key of Object.keys(layout))
        if (key.startsWith(prefix) || entries.has(key)) delete layout[key];
      w.layout.collapsed = false;
      w.commit();
      window.dispatchEvent(new Event("layout-reset"));
    },
  };
  actionButton(menu, reset);
  const commands = (): Action[] => [
    reset,
    ...[...entries.values()].map(({ def }) => ({
      label: "Open " + def.title,
      run: () => controls.get(def.id)?.(true),
    })),
  ];
  function dispose() {
    api.onDispose?.();
    observer.disconnect();
    shell.removeEventListener("open-panel", open);
    for (const id of entries.keys()) remove(id);
    row.before(area);
    row.remove();
    bottom.remove();
    menu.remove();
    toggle.remove();
    workspacePanels = undefined;
  }
  const api = {
    onDispose: undefined as (() => void) | undefined,
    first(id: string) {
      const entry = entries.get(id);
      if (!entry) return;
      const others = [...entries].filter(([key]) => key !== id);
      entries.clear();
      entries.set(id, entry);
      for (const [key, value] of others) entries.set(key, value);
      paint();
    },
    rename(id: string, name: string) {
      const entry = entries.get(id);
      if (!entry || entry.def.title === name) return;
      entry.def.title = entry.item.textContent = entry.panel.ariaLabel = name;
      const header = entry.panel.querySelector<HTMLElement>(".panelHead b")!;
      header.textContent = name;
      header.ariaLabel = "Panel actions for " + name;
      entry.panel.querySelector("select")!.ariaLabel = "Dock " + name;
      entry.panel.querySelector<HTMLElement>(
        ".panelHead button:last-child",
      )!.ariaLabel = "Close " + name;
      paint();
    },
    hasPlacement: (id: string) =>
      !!layout[prefix + id + "@" + w.active.id] ||
      layout[prefix + id]?.view === w.active.id,
    content: (id: string) => entries.get(id)?.def.content,
    controls,
    add,
    remove,
    menu,
    commands,
    dispose,
  };
  workspacePanels = api;
  return api;
}
