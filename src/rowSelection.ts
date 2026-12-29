import { confirmAction } from "./popup";
import { contextMenu, copyText, reference, type Action } from "./commands";
import {
  duplicateEntry,
  removeEntry,
  setLocal,
  type Membership,
} from "./membership";
import { entryButton, rowMenu, saveEntries } from "./entryUI";
import { isType } from "./packages/policy";
import type { Page } from "./packages/registry";
import type { Workspace } from "./storage";
type Item = { page: Page; row: Membership; original?: Page };
export function rowSelection() {
  const selected = new Set<string>();
  let anchor = "";
  function bind<T extends Item>(
    w: Workspace,
    db: Page,
    items: T[],
    visit: (m: T) => void,
    draw: () => void,
    open: (p: Page) => void,
  ) {
    const ids = items.map((m) => m.row.id),
      nodes = new Map<string, HTMLElement>(),
      data = db.database!;
    for (const key of selected) if (!ids.includes(key)) selected.delete(key);
    function paint() {
      for (const [id, node] of nodes)
        node.setAttribute("aria-selected", String(selected.has(id)));
    }
    function select(id: string, multi = false, range = false) {
      if (!multi) selected.clear();
      if (range && ids.includes(anchor)) {
        const a = ids.indexOf(anchor),
          b = ids.indexOf(id);
        for (const key of ids.slice(Math.min(a, b), Math.max(a, b) + 1))
          selected.add(key);
      } else {
        anchor = id;
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
      }
      paint();
    }
    return (el: HTMLElement, item: T, root: HTMLElement) => {
      const id = item.row.id;
      nodes.set(id, el);
      el.tabIndex = 0;
      el.setAttribute("aria-selected", String(selected.has(id)));
      const operations = rowMenu(root, w, db, item.row, draw, open, false);
      const menu = entryButton(root);
      el.addEventListener(
        "click",
        (e) => {
          if (
            (e.target as Element).closest(
              "input,textarea,select,a,.entryActions",
            )
          )
            return;
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
          }
          select(id, e.metaKey || e.ctrlKey, e.shiftKey);
        },
        true,
      );
      function actions() {
        const rows = selected.has(id)
          ? items.filter((m) => selected.has(m.row.id))
          : [item];
        const n = rows.length,
          list: Action[] = [];
        if (n === 1) {
          list.push({
            id: "entry.open",
            label: item.row.instance ? "Open instance" : "Open original",
            run: () => visit(item),
          });
          if (item.original && !item.row.instance)
            list.push({
              id: "entry.reference",
              label: "Copy reference",
              run: () => copyText(reference(item.original!)),
            });
          list.push(...operations);
        }
        const valid = () =>
          w.editable(db) &&
          w.pages.get(db.id) === db &&
          db.database === data &&
          n &&
          !rows.some(
            (m) =>
              m.row.implicit ||
              !data.entries?.includes(m.row) ||
              m.row.source.startsWith("restricted:"),
          );
        if (!valid()) return list;
        function apply(run: () => void) {
          if (!valid()) return;
          run();
          saveEntries(w, db);
          draw();
        }
        if (n > 1)
          list.push(
            {
              id: "entry.duplicate",
              label: "Duplicate " + n + " entries",
              run: () =>
                apply(() =>
                  rows.forEach(({ row }) => duplicateEntry(data, row)),
                ),
            },
            {
              id: "entry.remove",
              destructive: true,
              label: "Remove " + n + " from collection",
              run: async () => {
                if (
                  await confirmAction(
                    "Remove " +
                      n +
                      " entries, including embedded instances and local values? Linked pages stay.",
                  )
                )
                  apply(() =>
                    rows.forEach(({ row }) => removeEntry(data, row)),
                  );
              },
            },
          );
        for (const f of data.localFields ?? [])
          if (
            f.kind === "check" &&
            rows.every(
              (m) => !f.appliesTo || isType(m.page.typeId, f.appliesTo),
            )
          )
            for (const value of [true, false])
              if (
                rows.some(
                  ({ row }) =>
                    Boolean(row.values[f.id] ?? f.fallback) !== value,
                )
              )
                list.push({
                  id: "entry.set." + f.id + "." + value,
                  priority: 1,
                  label:
                    (f.id === "local.equipped"
                      ? value
                        ? "Equip"
                        : "Unequip"
                      : f.id === "local.prepared"
                        ? value
                          ? "Prepare"
                          : "Unprepare"
                        : (value ? "Set " : "Clear ") + f.name) +
                    (n > 1 ? " (" + n + ")" : ""),
                  run: () =>
                    apply(() =>
                      rows.forEach(({ row }) => setLocal(data, row, f, value)),
                    ),
                });
        return list;
      }
      menu.onclick = el.oncontextmenu = (e) => {
        if (
          e.shiftKey ||
          (e.target as Element).closest("input,textarea,select,a")
        )
          return;
        contextMenu(e, actions());
      };
      el.onkeydown = (e) => {
        if (e.target !== el) return;
        if (e.key === "Escape") selected.clear();
        else if ((e.ctrlKey || e.metaKey) && e.key === "a")
          ids.forEach((k) => selected.add(k));
        else if (e.key === "Enter") visit(item);
        else if (e.key === " ") select(id, e.ctrlKey || e.metaKey, e.shiftKey);
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          const next = ids[ids.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1)];
          if (next) {
            nodes.get(next)?.focus();
            select(next, false, e.shiftKey);
          }
        } else if (e.key === "Delete")
          actions()
            .find((a) => a.id === "entry.remove")
            ?.run();
        else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
          el.dispatchEvent(
            new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
          );
        else return;
        e.preventDefault();
        e.stopPropagation();
        paint();
      };
    };
  }
  return {
    bind,
    clear: () => {
      selected.clear();
      anchor = "";
    },
  };
}
