import { contextMenu, copyText, reference, type Action } from "./commands";
import { link, removeEntry, setLocal, type Membership } from "./membership";
import { rowMenu, saveEntries } from "./entryUI";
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
      const operations = rowMenu(root, w, db, item.row, draw, open);
      root.oncontextmenu = null;
      el.addEventListener(
        "click",
        (e) => {
          if ((e.target as Element).closest("input,textarea,select,a")) return;
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
          }
          select(id, e.metaKey || e.ctrlKey, e.shiftKey);
        },
        true,
      );
      function actions() {
        const rows = items.filter((m) => selected.has(m.row.id));
        const n = rows.length,
          list: Action[] = [];
        if (n === 1) {
          list.push({ label: "Open original", run: () => visit(item) });
          if (item.original)
            list.push({
              label: "Copy reference",
              run: () => copyText(reference(item.original!)),
            });
          list.push(...operations);
        }
        const valid = () =>
          w.editable(db) &&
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
              label: "Duplicate " + n + " entries",
              run: () =>
                apply(() =>
                  rows.forEach(({ row }) => link(data, row.source, row.values)),
                ),
            },
            {
              label: "Remove " + n + " from collection",
              run: () => {
                if (
                  confirm(
                    "Remove " +
                      n +
                      " entries and their local values? Original pages stay.",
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
              list.push({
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
                  " (" +
                  n +
                  ")",
                run: () =>
                  apply(() =>
                    rows.forEach(({ row }) => setLocal(data, row, f, value)),
                  ),
              });
        return list;
      }
      el.oncontextmenu = (e) => {
        if (
          e.shiftKey ||
          (e.target as Element).closest("input,textarea,select,a")
        )
          return;
        if (!selected.has(id)) select(id);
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
            .find((a) => a.label.startsWith("Remove "))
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
