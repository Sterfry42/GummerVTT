import {
  createElement,
  FolderTree,
  MessageSquare,
  Library,
  Swords,
  Layers,
  ScanSearch,
  StickyNote,
  CircleHelp,
  Settings,
  PanelsTopLeft,
} from "lucide";
import type { Workspace } from "./storage";
import { actionButton, contextMenu, resolve, type Action } from "./commands";

type Dock = "left" | "right" | "bottom" | "float";
export type Placement = {
  dock: Dock;
  pinned: boolean;
  group?: number;
  position?: number;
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
  const desk = document.getElementById("desk")!,
    center = document.getElementById("center")!,
    nav = document.getElementById("sidebar")!;
  const body = div(desk, "workBody"),
    stack = div(body, "workStack"),
    row = div(stack, "boardRow");
  const rail = div(body, "activityRail");
  function positionRail() {
    rail.classList.toggle("onRight", !!w.layout.activityRight);
    if (w.layout.activityRight) stack.after(rail);
    else stack.before(rail);
  }
  positionRail();
  rail.role = "toolbar";
  rail.ariaLabel = "Workspace tools";
  rail.ariaOrientation = "vertical";
  const icons = div(rail, "activityIcons");
  const menu = div(desk, "panelMenu");
  menu.popover = "auto";
  const layout = (w.layout.panels ??= {}),
    sizes = (w.layout.dockSizes ??= {}),
    prefix = (w.scope ?? "local") + ":";
  const controls = new Map<string, (yes: boolean) => void>();
  type Side = Exclude<Dock, "float">;
  type Entry = {
    def: PanelDefinition;
    state: Placement;
    panel: HTMLElement;
    item: HTMLButtonElement;
    key: string;
    head: HTMLElement;
  };
  const entries = new Map<string, Entry>();
  const sides: Side[] = ["left", "right", "bottom"];
  let sequence = Math.max(0, ...Object.values(layout).map((p) => p.order ?? 0)),
    maximized: Entry | undefined;
  const btn = (host: HTMLElement, label: string, run: () => void) =>
    actionButton(host, { label, run });
  function icon(
    host: HTMLElement,
    name: string,
    glyph: typeof Library,
    run: () => void,
  ) {
    const b = btn(host, name, run);
    b.replaceChildren(createElement(glyph));
    b.title = name;
    b.ariaLabel = name;
    return b;
  }
  function resizeHandle(
    parent: HTMLElement,
    label: string,
    start: () => (dx: number, dy: number) => void,
    split = false,
  ) {
    const grip = div(parent, split ? "groupGrip" : "dockGrip");
    grip.role = "separator";
    grip.ariaOrientation =
      (parent.dataset.dock === "bottom") !== split ? "horizontal" : "vertical";
    grip.tabIndex = 0;
    grip.ariaLabel = label;
    grip.onkeydown = (e) => {
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      e.stopPropagation();
      start()(
        e.key === "ArrowLeft" ? -20 : e.key === "ArrowRight" ? 20 : 0,
        e.key === "ArrowUp" ? -20 : e.key === "ArrowDown" ? 20 : 0,
      );
      paint();
      w.commit();
    };
    grip.onpointerdown = (e) => {
      if (e.button) return;
      e.preventDefault();
      const adjust = start();
      grip.setPointerCapture(e.pointerId);
      grip.onpointermove = (m) => {
        adjust(m.clientX - e.clientX, m.clientY - e.clientY);
        paint();
      };
      grip.onlostpointercapture = () => {
        grip.onpointermove = null;
        w.commit();
      };
    };
    return grip;
  }
  function dock(side: Side) {
    const bottom = side === "bottom",
      root = div(bottom ? stack : row, "boardDock " + side);
    root.dataset.dock = side;
    const key = prefix + side;
    const dimensions = () => (sizes[key] ??= {});
    const groups = [0, 1].map((i) => {
      const node = div(root, "dockGroup");
      node.dataset.group = String(i);
      const tabs = div(node, "dockTabs");
      return { node, tabs };
    });
    const divider = resizeHandle(
      root,
      "Resize split " + side,
      () => {
        const length = bottom ? root.clientWidth : root.clientHeight,
          ratio = dimensions().ratio ?? 0.5;
        return (dx, dy) =>
          (dimensions().ratio = Math.min(
            0.8,
            Math.max(0.2, ratio + (bottom ? dx : dy) / length),
          ));
      },
      true,
    );
    groups[1].node.before(divider);
    resizeHandle(root, "Resize " + side + " dock", () => {
      const size = bottom ? root.clientHeight : root.clientWidth;
      return (dx, dy) =>
        (dimensions().size = Math.max(
          bottom ? 150 : 205,
          Math.min(
            (bottom ? stack.clientHeight : stack.clientWidth) * 0.45,
            size + (bottom ? -dy : side === "left" ? dx : -dx),
          ),
        ));
    });
    return { root, groups, divider, key };
  }
  const left = dock("left");
  row.append(center);
  const docks = { left, right: dock("right"), bottom: dock("bottom") };
  const preview = div(body, "dropPreview");
  preview.hidden = true;
  const members = (side: Dock, g: number) =>
    [...entries.values()]
      .filter(
        (e) =>
          e.state.open && e.state.dock === side && (e.state.group ?? 0) === g,
      )
      .sort((a, b) => (a.state.position ?? 0) - (b.state.position ?? 0));
  function commit() {
    for (const e of entries.values()) layout[e.key] = e.state;
    paint();
    w.commit();
  }
  // Drop or reorder a single tab. Each dock supports a pair of independent groups.
  function place(
    e: Entry,
    side: Dock,
    g = 0,
    index = Infinity,
    x?: number,
    y?: number,
  ) {
    if (e.state.locked) return;
    maximized = undefined;
    const list = members(side, g).filter((o) => o !== e);
    list.splice(index, 0, e);
    list.forEach((o, i) => (o.state.position = i));
    Object.assign(e.state, {
      dock: side,
      group: g,
      open: true,
      collapsed: false,
      order: ++sequence,
    });
    if (x !== undefined) Object.assign(e.state, { x, y });
    if (e.def.scope === "document") e.state.pinned = true;
    commit();
    e.def.onOpen?.();
  }
  function toggle(id: string) {
    const e = entries.get(id);
    if (!e) return;
    if (
      (!maximized || maximized === e) &&
      e.state.open &&
      !e.panel.hidden &&
      !e.state.collapsed
    ) {
      maximized = undefined;
      e.state.collapsed = true;
      commit();
    } else controls.get(id)?.(true);
  }
  function maximize(e: Entry) {
    maximized = maximized === e ? undefined : e;
    e.state.collapsed = false;
    e.state.order = ++sequence;
    paint();
  }
  function actions(e: Entry, ev: MouseEvent) {
    const { state: s, def } = e,
      g = s.group ?? 0,
      list = members(s.dock, g),
      i = list.indexOf(e);
    contextMenu(
      ev,
      resolve(w, { kind: "panel", panel: def.id, id: def.id }, [
        ...([...sides, "float"] as Dock[]).map((side) => ({
          label: side === "float" ? "Float" : "Dock " + side,
          enabled: () => !s.locked && s.dock !== side,
          run: () => place(e, side),
        })),
        ...(s.dock === "float"
          ? []
          : [
              {
                label: members(s.dock, 1 - g).length
                  ? "Move to other group"
                  : "Split dock",
                enabled: () =>
                  !s.locked &&
                  (list.length > 1 || !!members(s.dock, 1 - g).length),
                run: () => place(e, s.dock, 1 - g),
              },
              ...[-1, 1].map((d) => ({
                label: d < 0 ? "Move tab earlier" : "Move tab later",
                enabled: () => !s.locked && !!list[i + d],
                run: () => place(e, s.dock, g, i + d),
              })),
            ]),
        {
          label: s.locked ? "Unlock placement" : "Lock placement",
          run: () => {
            s.locked = !s.locked;
            commit();
          },
        },
        {
          label: maximized === e ? "Restore" : "Maximize",
          run: () => {
            if (maximized !== e) controls.get(def.id)?.(true);
            maximize(e);
          },
        },
        { label: "Close", run: () => controls.get(def.id)?.(false) },
      ]),
    );
  }
  function fit(e: Entry) {
    const s = e.state,
      p = e.panel;
    const width = Math.min(stack.clientWidth, s.width ?? 360),
      height = Math.min(
        stack.clientHeight,
        s.collapsed ? 44 : (s.height ?? 460),
      );
    Object.assign(p.style, {
      width: width + "px",
      height: height + "px",
      left:
        Math.max(
          0,
          Math.min(
            stack.clientWidth - width,
            s.x ?? stack.clientWidth - width - 16,
          ),
        ) + "px",
      top: Math.max(0, Math.min(stack.clientHeight - height, s.y ?? 50)) + "px",
    });
  }
  let cancelDrag: () => void = () => {};
  function draggable(el: HTMLElement, e: Entry) {
    el.oncontextmenu = (ev) => actions(e, ev);
    el.onkeydown = (ev) => {
      if (ev.key === "F10" && ev.shiftKey) {
        ev.preventDefault();
        ev.stopPropagation();
        const r = el.getBoundingClientRect();
        el.dispatchEvent(
          new MouseEvent("contextmenu", {
            clientX: r.left,
            clientY: r.bottom,
            cancelable: true,
          }),
        );
      }
    };
    el.onauxclick = (ev) => {
      if (ev.button === 1) controls.get(e.def.id)?.(false);
    };
    el.onpointerdown = (ev) => {
      if (ev.button || e.state.locked) return;
      cancelDrag();
      const x = ev.clientX,
        y = ev.clientY;
      let drop: (() => void) | undefined;
      const stop = () => {
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", stop, true);
        window.removeEventListener("keydown", escape, true);
        preview.hidden = true;
        cancelDrag = () => {};
      };
      const escape = (k: KeyboardEvent) => {
        if (k.key === "Escape") {
          k.stopImmediatePropagation();
          stop();
        }
      };
      const end = () => {
        stop();
        if (drop) {
          const suppress = (c: MouseEvent) => {
            c.preventDefault();
            c.stopImmediatePropagation();
          };
          window.addEventListener("click", suppress, {
            capture: true,
            once: true,
          });
          setTimeout(
            () => window.removeEventListener("click", suppress, true),
            0,
          );
          drop();
        }
      };
      const move = (m: PointerEvent) => {
        const X = m.clientX,
          Y = m.clientY;
        if (!drop && Math.hypot(X - x, Y - y) < 6) return;
        if (!drop) window.getSelection()?.removeAllRanges();
        m.preventDefault();
        const r = stack.getBoundingClientRect(),
          target = document.elementFromPoint(X, Y);
        const draw = (l: number, t: number, width: number, height: number) => {
          preview.hidden = false;
          Object.assign(preview.style, {
            left: l + "px",
            top: t + "px",
            width: width + "px",
            height: height + "px",
          });
        };
        const node = target?.closest<HTMLElement>(".dockGroup");
        if (node) {
          const side = node.parentElement!.dataset.dock as Side,
            g = Number(node.dataset.group),
            box = node.getBoundingClientRect();
          if (target?.closest(".dockTabs")) {
            const tabs = [
              ...node.querySelectorAll<HTMLElement>(".dockTabs [data-tab]"),
            ].filter((t) => t.dataset.tab !== e.def.id);
            let i = tabs.findIndex(
              (t) => X < t.getBoundingClientRect().left + t.offsetWidth / 2,
            );
            if (i < 0) i = tabs.length;
            draw(
              tabs[i]?.getBoundingClientRect().left ??
                tabs.at(-1)?.getBoundingClientRect().right ??
                box.left,
              box.top,
              4,
              36,
            );
            drop = () => place(e, side, g, i);
            return;
          }
          const vertical = side !== "bottom",
            fraction = vertical
              ? (Y - box.top) / box.height
              : (X - box.left) / box.width;
          if (
            !members(side, 1 - g).length &&
            (fraction < 0.35 || fraction > 0.65) &&
            members(side, g).some((o) => o !== e)
          ) {
            const half = fraction < 0.5 ? 0 : 1;
            draw(
              box.left + (vertical ? 0 : (half * box.width) / 2),
              box.top + (vertical ? (half * box.height) / 2 : 0),
              box.width / (vertical ? 1 : 2),
              box.height / (vertical ? 2 : 1),
            );
            drop = () => {
              for (const o of members(side, g)) o.state.group = 1 - half;
              place(e, side, half);
            };
            return;
          }
          draw(box.left, box.top, box.width, box.height);
          drop = () => place(e, side, g);
          return;
        }
        const side =
          X < r.left + 48
            ? "left"
            : X > r.right - 48
              ? "right"
              : Y > r.bottom - 50
                ? "bottom"
                : undefined;
        if (side) {
          const size = side === "bottom" ? r.height * 0.33 : r.width * 0.27;
          draw(
            side === "right" ? r.right - size : r.left,
            side === "bottom" ? r.bottom - size : r.top,
            side === "bottom" ? r.width : size,
            side === "bottom" ? size : r.height,
          );
          drop = () => place(e, side);
          return;
        }
        const box = e.panel.getBoundingClientRect(),
          floating = e.state.dock === "float" && el.parentElement === e.head;
        const l = floating ? box.left + X - x : X - 95,
          t = floating ? box.top + Y - y : Y - 18;
        draw(l, t, e.state.width ?? 360, e.state.height ?? 460);
        drop = () => place(e, "float", 0, 0, l - r.left, t - r.top);
      };
      cancelDrag = stop;
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", stop, true);
      window.addEventListener("keydown", escape, true);
    };
  }
  function tab(host: HTMLElement, e: Entry, active: boolean) {
    const name = e.def.title,
      id = e.def.id;
    const b = btn(host, name, () => {
      if (!active || e.state.collapsed) controls.get(id)?.(true);
    });
    b.dataset.tab = id;
    b.ariaPressed = String(active);
    b.title = name + " · Drag to dock or double-click to maximize";
    b.ondblclick = () => maximize(e);
    if (id === "chat") {
      b.classList.add("chatToggle");
      b.dataset.unread = e.item.dataset.unread ?? "";
    }
    draggable(b, e);
    if (active) {
      const close = btn(host, "×", () => {
        controls.get(id)?.(false);
        e.item.focus();
      });
      close.ariaLabel = close.title = "Close " + name;
    }
  }
  function panelButtons(host: HTMLElement, e: Entry) {
    const more = btn(host, "⋯", () => {});
    more.ariaLabel = more.title = "Panel actions for " + e.def.title;
    more.onclick = (event) => actions(e, event);
    const fold = btn(host, e.state.collapsed ? "+" : "−", () =>
      toggle(e.def.id),
    );
    fold.ariaLabel = fold.title =
      (e.state.collapsed ? "Expand " : "Collapse ") + e.def.title;
  }
  function paint() {
    // Activation order chooses the visible tab without changing its saved position.

    for (const e of entries.values()) {
      const { state: s, panel: p, head } = e,
        float = s.dock === "float";
      p.dataset.dock = s.dock;
      head.hidden = !float;
      p.classList.toggle("folded", !!s.collapsed);
      p.classList.toggle("fullPanel", maximized === e);
      p.hidden = !s.open;
      if (float) {
        if (p.parentElement !== stack) stack.append(p);
        fit(e);
        head.replaceChildren();
        tab(head, e, true);
        panelButtons(head, e);
      } else {
        head.replaceChildren();
        p.removeAttribute("style");
        if (!s.open && p.parentElement !== body) body.append(p);
      }
    }
    for (const side of sides) {
      const { root, groups, divider, key } = docks[side],
        bottom = side === "bottom";
      root.style[bottom ? "height" : "width"] =
        (sizes[key]?.size ?? (bottom ? 260 : side === "left" ? 260 : 320)) +
        "px";
      for (const [i, { node, tabs }] of groups.entries()) {
        const list = members(side, i);
        node.hidden = !list.length;
        if (!list.length) {
          tabs.replaceChildren();
          node.classList.remove("fullGroup");
          continue;
        }
        const active = list.reduce((a, b) =>
          (b.state.order ?? 0) > (a.state.order ?? 0) ? b : a,
        );
        node.classList.toggle("fullGroup", active === maximized);
        node.style.flexGrow = String(
          2 * (i ? 1 - (sizes[key]?.ratio ?? 0.5) : (sizes[key]?.ratio ?? 0.5)),
        );
        node.classList.toggle("minGroup", !!active.state.collapsed);
        tabs.replaceChildren();
        const strip = div(tabs, "tabStrip");
        for (const e of list) {
          if (e.panel.parentElement !== node) node.append(e.panel);
          e.panel.hidden = active !== e || !!e.state.collapsed;
          tab(strip, e, e === active);
        }
        const add = btn(tabs, "+", () => {});
        add.title = add.ariaLabel = "Add panel";
        add.onclick = (ev) =>
          contextMenu(
            ev,
            [...entries.values()]
              .filter(
                (o) =>
                  o.def.scope !== "document" &&
                  !o.state.locked &&
                  !list.includes(o),
              )
              .map((o) => ({
                label: o.def.title,
                run: () => place(o, side, i),
              })),
          );
        panelButtons(tabs, active);
        const selected = strip.querySelector<HTMLElement>(
          '[aria-pressed="true"]',
        )!;
        strip.scrollLeft = Math.max(
          0,
          selected.offsetLeft + selected.offsetWidth + 24 - strip.clientWidth,
        );
      }
      root.hidden = groups.every((g) => g.node.hidden);
      divider.hidden = groups.some(
        (g) => g.node.hidden || g.node.classList.contains("minGroup"),
      );
      root.classList.toggle(
        "folded",
        !root.hidden &&
          groups.every(
            (g) => g.node.hidden || g.node.classList.contains("minGroup"),
          ),
      );
    }
    for (const e of entries.values()) {
      e.item.ariaPressed = String(!e.panel.hidden && !e.state.collapsed);
      e.item.classList.toggle("isOpen", !!e.state.open);
    }
  }
  const glyphs: Record<string, typeof Library> = {
    navigation: FolderTree,
    chat: MessageSquare,
    entities: Library,
    scene: Layers,
    inspector: ScanSearch,
    combat: Swords,
    notecards: StickyNote,
  };
  function add(def: PanelDefinition) {
    const key = prefix + def.id,
      stored: Partial<Placement> = layout[key] ?? layout[def.id];
    const state: Placement = {
      dock: "right",
      pinned: false,
      ...def.defaults,
      ...stored,
    };
    if (![...sides, "float"].includes(state.dock)) state.dock = "right";
    state.open ??= state.pinned;
    state.position ??= Object.keys(glyphs).indexOf(def.id);
    if (state.group !== 1) state.group = 0;

    const panel = div(body, "entityDrawer panel");
    panel.ariaLabel = def.title;
    panel.dataset.panel = def.id;
    panel.dataset.scope = def.scope;
    const head = div(panel, "dockTabs floatTabs");
    panel.append(def.content);
    const item = icon(icons, def.title, glyphs[def.id] ?? PanelsTopLeft, () =>
      toggle(def.id),
    );
    item.style.order = String(Object.keys(glyphs).indexOf(def.id));
    item.dataset.activity = def.id;
    item.hidden = def.scope === "document";
    if (def.id === "chat") {
      item.classList.add("chatToggle");
      item.id = "chatTab";
      item.dataset.unread = def.content.dataset.unread ?? "";
    }
    const e = { state, def, key, item, panel, head };
    entries.set(def.id, e);
    draggable(item, e);
    const grip = resizeHandle(panel, "Resize " + def.title, () => {
      const width = panel.clientWidth,
        height = panel.clientHeight;
      return (dx, dy) => {
        if (!state.locked) {
          state.width = Math.max(240, Math.min(stack.clientWidth, width + dx));
          state.height = Math.max(
            160,
            Math.min(stack.clientHeight, height + dy),
          );
        }
      };
    });
    grip.classList.add("floatGrip");
    function show(yes: boolean) {
      maximized = undefined;
      if (yes && desk.clientWidth <= 840 && state.dock !== "float") {
        for (const o of entries.values())
          if (o.state.dock !== state.dock && o.state.dock !== "float")
            o.state.collapsed = true;
      }
      state.open = yes;
      state.collapsed = false;
      state.order = ++sequence;
      state.pinned = def.scope === "document" && yes;
      commit();
      if (yes) {
        def.onOpen?.();
        window.dispatchEvent(
          new CustomEvent("workspace-panel", { detail: panel }),
        );
      } else def.onClose?.();
    }
    controls.set(def.id, show);
    panel.onpointerdown = () => {
      if (state.dock === "float") {
        for (const o of entries.values()) o.panel.style.zIndex = "";
        panel.style.zIndex = "14";
      }
    };
    paint();
    return show;
  }
  function remove(id: string) {
    const e = entries.get(id);
    if (!e) return;
    if (maximized === e) maximized = undefined;
    e.panel.remove();
    e.item.remove();
    entries.delete(id);
    controls.delete(id);
    paint();
  }
  const reset: Action = {
    id: "layout.reset",
    label: "Reset workspace layout",
    run: () => {
      for (const key in layout)
        if (key.startsWith(prefix) || entries.has(key)) delete layout[key];
      for (const key in sizes) if (key.startsWith(prefix)) delete sizes[key];
      if (w.layout.navigationFilter)
        delete w.layout.navigationFilter[w.scope ?? "local"];
      w.layout.activityRight = false;
      w.layout.collapsed = false;
      w.commit();
      window.dispatchEvent(new Event("layout-reset"));
    },
  };
  function moveRail(): Action {
    return {
      label:
        "Move activity bar to " + (w.layout.activityRight ? "left" : "right"),
      run: () => {
        w.layout.activityRight = !w.layout.activityRight;
        positionRail();
        w.commit();
      },
    };
  }
  rail.oncontextmenu = (ev) => contextMenu(ev, [moveRail(), reset]);
  icon(rail, "Help & shortcuts", CircleHelp, () =>
    window.dispatchEvent(new Event("workspace-help")),
  );
  const settings = icon(rail, "Workspace settings", Settings, () => {});
  settings.popoverTargetElement = menu;
  menu.ontoggle = () => {
    if (menu.matches(":popover-open")) {
      const right = w.layout.activityRight;
      menu.style.right = right ? rail.offsetWidth + 2 + "px" : "auto";
      menu.style.left = right ? "auto" : rail.offsetWidth + 2 + "px";
      menu.style.bottom = "6px";
    }
  };
  for (const a of [
    {
      label: "Change appearance",
      run: () => document.getElementById("theme")!.click(),
    },
    {
      label: "Change Gummer logo",
      run: () =>
        document
          .getElementById("brand")!
          .dispatchEvent(new MouseEvent("contextmenu")),
    },
    reset,
  ])
    btn(menu, a.label, () => {
      menu.hidePopover();
      a.run();
    });
  const commands = (): Action[] => [
    reset,
    moveRail(),
    ...[...entries.values()].map(({ def }) => ({
      id: "panel.open." + def.id,
      label: "Open " + def.title,
      run: () => controls.get(def.id)?.(true),
    })),
  ];
  const observer = new ResizeObserver(() => {
    for (const e of entries.values()) if (e.state.dock === "float") fit(e);
  });
  observer.observe(stack);
  function escape(ev: KeyboardEvent) {
    if (ev.key === "Escape" && maximized) {
      ev.stopPropagation();
      maximized = undefined;
      paint();
    }
  }
  window.addEventListener("keydown", escape, true);
  const open = (ev: Event) => controls.get((ev as CustomEvent).detail)?.(true);
  shell.addEventListener("open-panel", open);
  function dispose() {
    cancelDrag();
    api.onDispose?.();
    observer.disconnect();
    window.removeEventListener("keydown", escape, true);
    shell.removeEventListener("open-panel", open);
    desk.before(nav);
    body.before(center);
    body.remove();
    menu.remove();
    workspacePanels = undefined;
  }
  const api = {
    onDispose: undefined as (() => void) | undefined,
    rename(id: string, name: string) {
      const e = entries.get(id);
      if (e && e.def.title !== name) {
        e.def.title = e.item.title = e.panel.ariaLabel = name;
        paint();
      }
    },
    hasPlacement: (id: string) => !!layout[prefix + id],
    content: (id: string) => entries.get(id)?.def.content,
    controls,
    add,
    remove,
    menu,
    commands,
    dispose,
    toggle,
  };
  workspacePanels = api;
  add({
    id: "navigation",
    title: "Navigation",
    content: nav,
    scope: "campaign",
    defaults: { dock: "left", open: innerWidth > 840 },
  });
  for (const def of [campaignChat, ...definitions]) if (def) add(def);
  requestAnimationFrame(() => {
    const log = body.querySelector(".chatLog");
    if (log) log.scrollTop = log.scrollHeight;
  });
  return api;
}
