import type { Workspace } from "./storage.ts";
import { packages, type Page } from "./packages/registry.ts";
import type { Token } from "./model.ts";

export type Action = {
  label: string;
  run: () => void;
  hint?: string;
  shortcut?: string;
  visible?: () => boolean;
  enabled?: () => boolean;
  primary?: boolean;
};
export type Context = {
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
  const actions = [...local];
  for (const pkg of packages.values())
    if (pkg.commands && w.enabled(pkg.id)) {
      for (const cmd of pkg.commands(w, context)) {
        actions.push({
          ...cmd,
          visible: () => w.enabled(pkg.id) && cmd.visible?.() !== false,
        });
      }
    }
  return actions
    .filter((a) => a.visible?.() !== false)
    .map((a) => ({
      ...a,
      hint: a.hint ?? a.shortcut,
      run: () => {
        if (a.visible?.() !== false && a.enabled?.() !== false) a.run();
      },
    }));
}
export function shortcut(e: KeyboardEvent, actions: Action[]) {
  const key =
    (e.ctrlKey || e.metaKey ? "Mod+" : "") +
    (e.shiftKey ? "Shift+" : "") +
    e.key.toLowerCase();
  const action = actions.find(
    (a) => a.shortcut?.toLowerCase() === key.toLowerCase(),
  );
  if (!action || e.altKey || action.enabled?.() === false) return false;
  e.preventDefault();
  if (!e.repeat) action.run();
  return true;
}
export function actionButton(host: HTMLElement, a: Action) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = a.label;
  b.disabled = a.enabled?.() === false;
  if (a.hint) b.title = a.hint;
  if (a.shortcut) b.title = a.label + " (" + a.shortcut + ")";
  b.onclick = a.run;
  host.append(b);
  return b;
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
    e.shiftKey ||
    target.closest("input,textarea,select,a") ||
    target.closest("[contenteditable]")?.getAttribute("contenteditable") ===
      "true" ||
    (!target.closest("[contenteditable=false]") &&
      !window.getSelection()?.isCollapsed &&
      window.getSelection()?.containsNode(target, true))
  )
    return;
  e.preventDefault();
  e.stopPropagation();
  dismiss();
  const menu = (current = document.createElement("div"));
  menu.className = "panelMenu actionsMenu";
  menu.popover = "auto";
  menu.role = "menu";
  menu.style.maxHeight = "calc(100dvh - 12px)";
  menu.style.overflow = "auto";
  menu.style.maxWidth = "calc(100vw - 12px)";
  const prior = document.activeElement as HTMLElement | null;
  const close = () => {
    menu.remove();
    if (current === menu) current = undefined;
  };
  const buttons = actions
    .map((a) => {
      const b = actionButton(menu, {
        ...a,
        run: () => {
          close();
          prior?.focus({ preventScroll: true });
          a.run();
        },
      });
      b.role = "menuitem";
      if (a.shortcut) {
        const k = document.createElement("kbd");
        k.textContent = a.shortcut;
        b.append(k);
      }
      return b;
    })
    .filter((b) => !b.disabled);
  menu.onkeydown = (ev) => {
    ev.stopPropagation();
    if (ev.key === "Escape") {
      ev.preventDefault();
      close();
      prior?.focus();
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
      buttons[(next + buttons.length) % buttons.length].focus();
    }
  };
  menu.ontoggle = () => {
    if (!menu.matches(":popover-open")) close();
  };
  document.body.append(menu);
  menu.showPopover();
  const rect = target.getBoundingClientRect();
  menu.style.left =
    Math.max(
      4,
      Math.min(e.clientX || rect.left, innerWidth - menu.offsetWidth - 6),
    ) + "px";
  menu.style.top =
    Math.max(
      4,
      Math.min(e.clientY || rect.bottom, innerHeight - menu.offsetHeight - 6),
    ) + "px";
  buttons[0]?.focus({ preventScroll: true });
}
export function copyText(text: string) {
  const fallback = () => window.prompt("Copy text", text);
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
