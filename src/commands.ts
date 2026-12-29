import { ask, popup } from "./popup.ts";
import { searchField } from "./controls.ts";
import type { Workspace } from "./storage.ts";
import { packages, type Page } from "./packages/registry.ts";
import type { Token } from "./model.ts";

export type Action = {
  id?: string;
  children?: Action[];
  priority?: number;
  destructive?: boolean;
  disabled?: string;
  warning?: string;
  keywords?: string[];
  aliases?: string[];
  contextLabel?: string;
  rank?: number;
  category?: string;
  icon?: () => Element;
  description?: string;
  token?: Token;
  page?: Page;
  permitted?: () => boolean;
  label: string;
  run: () => void;
  hint?: string;
  shortcut?: string;
  visible?: () => boolean;
  enabled?: () => boolean;
  primary?: boolean;
};
export type Context = {
  user?: string;
  referee?: boolean;
  preview?: boolean;
  campaign?: string;
  scene?: string;
  panel?: string;
  actor?: Page;
  actingToken?: Token;
  selection?: Token[];
  recipients?: Token[];
  event?: import("./events.ts").Combat;
  packages?: string[];
  kind:
    | "workspace"
    | "page"
    | "board"
    | "token"
    | "panel"
    | "block"
    | "entity"
    | "message"
    | "combatant";
  page?: Page;
  token?: Token;
  id?: string;
};
export type Provider = (w: Workspace, context: Context) => Action[];
export function resolve(w: Workspace, context: Context, local: Action[] = []) {
  const activePackages = [...packages.values()].filter((p) => w.enabled(p.id));
  context = {
    user: w.user,
    referee: w.referee,
    preview: !!w.preview,
    campaign: w.scope || undefined,
    scene: w.layout.tabletop ? w.active?.boardId : undefined,
    packages: activePackages.map((p) => p.id),
    ...context,
  };
  const actions = [...local];
  for (const pkg of activePackages)
    if (pkg.commands) {
      for (const cmd of pkg.commands(w, context)) {
        actions.push({
          ...cmd,
          visible: () => w.enabled(pkg.id) && cmd.visible?.() !== false,
        });
      }
    }
  return bind(actions);
}
export function available(a: Action) {
  return a.visible?.() !== false && a.permitted?.() !== false;
}
export function executable(a: Action) {
  return available(a) && !a.disabled && a.enabled?.() !== false;
}
function bind(actions: Action[], parent?: Action): Action[] {
  return actions
    .filter(available)
    .map((a) => {
      const bound: Action = {
        ...a,
        hint: a.hint ?? a.shortcut,
        visible: () => available(a) && (!parent || available(parent)),
        enabled: () => executable(a) && (!parent || executable(parent)),
        run: () => {
          if (executable(bound)) a.run();
        },
      };
      if (a.children) bound.children = bind(a.children, bound);
      return bound;
    })
    .filter((a) => !a.children || a.children.length);
}
export function shortcut(e: KeyboardEvent, actions: Action[]) {
  const key =
    (e.ctrlKey || e.metaKey ? "Mod+" : "") +
    (e.shiftKey ? "Shift+" : "") +
    e.key.toLowerCase();
  const action = actions.find(
    (a) => a.shortcut?.toLowerCase() === key.toLowerCase(),
  );
  if (!action || e.altKey || !executable(action)) return false;
  e.preventDefault();
  if (!e.repeat) action.run();
  return true;
}
export function actionButton(host: HTMLElement, a: Action) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = a.label;
  b.disabled = !executable(a);
  if (a.destructive) b.classList.add("destructive");
  if (a.icon) b.prepend(a.icon());
  b.title = a.disabled ?? a.warning ?? a.description ?? a.hint ?? "";
  if (a.shortcut) b.title = a.label + " (" + a.shortcut + ")";
  b.onclick = () => {
    if (executable(a)) a.run();
  };
  host.append(b);
  return b;
}
export function leaves(actions: Action[]): Action[] {
  function flatten(items: Action[]): Action[] {
    return items.flatMap((a) => (a.children ? flatten(a.children) : [a]));
  }
  return flatten(bind(actions));
}
export function searchText(a: Action) {
  return [
    a.label,
    a.contextLabel,
    a.category,
    ...(a.keywords ?? []),
    ...(a.aliases ?? []),
  ]
    .join(" ")
    .toLowerCase();
}
export async function pickAction(title: string, actions: Action[]) {
  const all = leaves(actions);
  const content = document.createElement("div");
  content.className = "actionPicker";
  const field = searchField(content, "Search…", draw);
  const rows = document.createElement("div");
  content.append(rows);
  let choice: Action | undefined, first: Action | undefined;
  function draw(term: string) {
    rows.replaceChildren();
    first = undefined;
    const words = term.trim().toLowerCase().split(/\s+/);
    for (const a of all.filter(
      (a) => available(a) && words.every((w) => searchText(a).includes(w)),
    )) {
      if (!first && executable(a)) first = a;
      const b = actionButton(rows, {
        ...a,
        run: () => {
          choice = a;
          content.closest("form")!.requestSubmit();
        },
      });
      const detail =
        a.disabled || a.warning || a.contextLabel || a.description || a.hint;
      if (detail) {
        const small = document.createElement("small");
        small.textContent = detail;
        b.append(small);
      }
    }
    if (!rows.childElementCount) rows.textContent = "No matches";
    rows.scrollTop = 0;
  }
  content.onkeydown = (e) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const nodes = [
      field,
      ...rows.querySelectorAll<HTMLButtonElement>("button:enabled"),
    ];
    const index = nodes.indexOf(document.activeElement as HTMLInputElement);
    nodes[
      (index + nodes.length + (e.key === "ArrowDown" ? 1 : -1)) % nodes.length
    ].focus();
  };
  draw("");
  if (
    await popup({
      title,
      content,
      focus: field,
      submit: "Choose",
      onSubmit: () => {
        choice ??= first;
        if (!choice || !executable(choice)) {
          choice = undefined;
          throw Error("Choose an available option.");
        }
      },
    })
  )
    choice?.run();
}
export function menuRows(actions: Action[], level = 1): Action[] {
  const sorted = bind(actions).sort(
    (a, b) =>
      Number(!!a.destructive) - Number(!!b.destructive) ||
      (b.priority ?? 0) - (a.priority ?? 0),
  );
  const rows =
    sorted.length > 7
      ? [
          ...sorted.slice(0, 6),
          {
            label: "More…",
            run: () => void pickAction("More actions", sorted.slice(6)),
          },
        ]
      : sorted;
  return rows.map((a: Action) =>
    level >= 2 && a.children
      ? {
          ...a,
          children: undefined,
          run: () => void pickAction(a.label, a.children!),
        }
      : a,
  );
}
let current: HTMLElement | undefined;
export function dismiss() {
  current?.remove();
  current = undefined;
}
export function contextMenu(e: MouseEvent, actions: Action[]) {
  const target = e.target as HTMLElement;
  if (
    !actions.length ||
    !target?.closest ||
    target.closest("input,textarea,select,a") ||
    target.isContentEditable ||
    (!target.closest("[contenteditable=false]") &&
      !window.getSelection()?.isCollapsed &&
      window.getSelection()?.containsNode(target, true))
  )
    return;
  const rootRows = menuRows(actions);
  if (!rootRows.length) return;
  e.preventDefault();
  e.stopPropagation();
  dismiss();
  const prior = document.activeElement as HTMLElement | null;
  const rect = target.getBoundingClientRect();
  const root = document.createElement("div");
  current = root;
  let sub: HTMLElement | undefined;
  let trigger: HTMLButtonElement | undefined;
  function back() {
    sub?.remove();
    sub = undefined;
    trigger?.setAttribute("aria-expanded", "false");
    trigger = undefined;
  }
  function close() {
    back();
    root.remove();
    if (current === root) current = undefined;
  }
  function restore() {
    close();
    prior?.focus({ preventScroll: true });
  }
  function show(
    menu: HTMLElement,
    rows: Action[],
    anchor?: HTMLButtonElement,
    focus = true,
  ) {
    menu.className = "panelMenu actionsMenu";
    menu.popover = anchor ? "manual" : "auto";
    menu.role = "menu";
    menu.tabIndex = -1;
    menu.ariaLabel = anchor?.textContent || "Actions";
    const buttons = rows
      .map((a) => {
        const b = actionButton(menu, a);
        b.role = "menuitem";
        function expand(move: boolean) {
          if (!a.children || b.disabled) return;
          if (trigger !== b) {
            back();
            trigger = b;
            b.setAttribute("aria-expanded", "true");
            sub = document.createElement("div");
            show(sub, menuRows(a.children, 2), b, move);
          } else if (move)
            sub
              ?.querySelector("button:enabled")
              ?.scrollIntoView({ block: "nearest" });
          if (move)
            sub?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
        }
        if (a.children) {
          b.setAttribute("aria-haspopup", "menu");
          b.setAttribute("aria-expanded", "false");
          b.onkeydown = (ev) => {
            if (ev.key === "ArrowRight") {
              ev.preventDefault();
              expand(true);
            }
          };
        }
        if (!anchor)
          b.onpointerenter = (ev) => {
            if (ev.pointerType === "mouse") {
              if (trigger !== b) back();
              expand(false);
            }
          };
        if (a.shortcut || a.children) {
          const hint = document.createElement("kbd");
          hint.textContent = a.children ? "›" : a.shortcut!;
          b.append(hint);
        }
        b.onclick = () => {
          if (!executable(a)) return;
          if (a.children) return expand(true);
          restore();
          a.run();
        };
        return b;
      })
      .filter((b) => !b.disabled);
    menu.onkeydown = (ev) => {
      ev.stopPropagation();
      if (ev.key === "Escape" || (anchor && ev.key === "ArrowLeft")) {
        ev.preventDefault();
        if (anchor) {
          back();
          anchor.focus();
        } else restore();
        return;
      }
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = (
        {
          ArrowDown: i + 1,
          ArrowUp: i - 1,
          Home: 0,
          End: buttons.length - 1,
        } as Record<string, number>
      )[ev.key];
      if (next !== undefined && buttons.length) {
        ev.preventDefault();
        if (!anchor) back();
        buttons[(next + buttons.length) % buttons.length].focus();
      }
      if (ev.key === "Tab") close();
    };
    (anchor ? root : (target.closest("dialog[open]") ?? document.body)).append(
      menu,
    );
    menu.showPopover();
    const r = anchor?.getBoundingClientRect();
    const x = r
      ? r.right + menu.offsetWidth < innerWidth
        ? r.right
        : r.left - menu.offsetWidth
      : e.clientX || rect.left;
    const y = r ? r.top : e.clientY || rect.bottom;
    menu.style.left =
      Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 6)) + "px";
    menu.style.top =
      Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 6)) + "px";
    if (focus) (buttons[0] ?? menu).focus({ preventScroll: true });
  }
  root.ontoggle = () => {
    if (!root.matches(":popover-open")) close();
  };
  show(root, rootRows);
}
export function copyText(text: string) {
  const fallback = () => ask("Copy text", text);
  if (!navigator.clipboard) return fallback();
  navigator.clipboard
    .writeText(text)
    .then(() =>
      window.dispatchEvent(new CustomEvent("feedback", { detail: "Copied" })),
    )
    .catch(fallback);
}
export const reference = (page: Page, id?: string) =>
  "gummer://page/" +
  encodeURIComponent(page.id) +
  (id ? "#" + encodeURIComponent(id) : "");
