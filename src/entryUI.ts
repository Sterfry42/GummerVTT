import { contextMenu, type Action } from "./commands";
import type { Workspace } from "./storage";
import { entry, lookup } from "./library";
import { descendants, definition, types, type Page } from "./packages/registry";
import type { Field, Database } from "./catalog";
import {
  transfer,
  link,
  removeEntry,
  setLocal,
  type Membership,
} from "./membership";
import { pageDrag } from "./references";
import { personalType, isType } from "./packages/policy";

export function calculated() {
  const fields = new Map<string, Field>();
  for (const t of types.values())
    for (const f of t.sheet?.fields ?? []) {
      if (f.section)
        fields.set(f.id, { ...f, id: "calc." + f.id, name: "ƒ " + f.name });
    }
  return [...fields.values()];
}
export function saveEntries(w: Workspace, p: Page) {
  w.commit(p);
  window.dispatchEvent(new Event("property-update"));
}
function button(host: HTMLElement, text: string, run: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.onclick = run;
  host.append(b);
  return b;
}
export function pickEntry(
  w: Workspace,
  db: Page,
  refresh: () => void,
  replace?: Membership,
  base = "",
  open?: (p: Page) => void,
  createType = "core.page",
) {
  const d = document.createElement("dialog"),
    q = document.createElement("input"),
    list = document.createElement("div");
  const structural = !db.database!.explicitOnly && !replace;
  d.className = "entryPicker";
  d.ariaLabel = replace ? "Replace source" : "Add entry";
  q.placeholder = structural
    ? "Move an existing page here"
    : "Search pages and libraries";
  q.ariaLabel = q.placeholder;q.maxLength=60;
  d.append(q);
  button(d, "Close", () => d.close());
  d.append(list);
  function draw() {
    list.replaceChildren();
    const term = q.value.trim().toLowerCase();
    if (
      !replace &&
      !structural &&
      term &&
      open &&
      (w.referee || (w.personalParent(db.id) && personalType(createType)))
    ) {
      const title = q.value.trim();
      button(list, "Create “" + title + "”", () => {
        if (!d.open || !w.editable(db)||w.pages.get(db.id)!==db) return;
        const p = w.create(createType, title, db.id);
        link(db.database!, p.id);
        saveEntries(w, db);
        d.close();
        refresh();
        window.dispatchEvent(new Event("page-tree"));
        open(p);
      });
    }
    function option(
      source: string,
      title: string,
      detail: string,
      copy?: () => Page,
    ) {
      const line = document.createElement("div");
      line.className = "entryChoice";
      list.append(line);
      const use = (id: string) => {
        if (
          !d.open ||
          !w.editable(db) ||
          w.pages.get(db.id) !== db ||
          (replace &&
            !replace.implicit &&
            !db.database?.entries?.includes(replace))
        )
          return;
        if (structural) {
          moveHere(w, db, id);
          d.close();
          refresh();
          return;
        }
        if (replace) {
          const data = db.database!;
          if (replace.implicit) {
            if (!data.entries?.includes(replace)) data.entries!.push(replace);
            (data.excluded ??= []).push(replace.source);
            replace.implicit = false;
          }
          replace.source = id;
          delete replace.unresolved;
        } else link(db.database!, id);
        saveEntries(w, db);
        d.close();
        refresh();
      };
      const name = document.createElement("span");
      name.textContent = title + " · " + detail;
      line.append(name);
      button(line, structural ? "Move here" : replace ? "Relink" : "Add", () =>
        use(source),
      );
      if (!structural && copy)
        button(line, "Independent copy", () => use(copy().id));
    }
    for (const p of w.list
      .filter(
        (p) =>
          !p.boardOnly &&
          (!structural || canMove(w, db, p)) &&
          p.id !== db.id &&
          (!base || isType(p.typeId, base)) &&
          p.title.toLowerCase().includes(term),
      )
      .slice(0, 40)) {
      option(
        p.id,
        p.title,
        definition(p).label +
          " / " +
          (w.pages.get(p.parentId ?? "")?.title ?? "Campaign"),
        w.referee && p.parentId ? () => w.duplicate(p) : undefined,
      );
    }
    if (!structural)
      for (const r of lookup(w, term, base))
        option(
          r.id,
          r.title,
          r.group,
          w.referee && r.copy ? () => r.copy!(w) : undefined,
        );
    if (!list.childElementCount)
      list.textContent = "Type a name to find a page or library entry.";
  }
  q.oninput = draw;
  draw();
  document.body.append(d);
  d.onclose = () => d.remove();
  d.showModal();
  q.focus();
}
function canMove(w: Workspace, db: Page, p: Page) {
  return (
    w.referee &&
    w.editable(db) &&
    w.editable(p) &&
    p.parentId &&
    p.parentId !== db.id &&
    p.id !== w.scope &&
    !descendants(w.list, p.id).includes(db)
  );
}
function moveHere(w: Workspace, db: Page, id: string) {
  const p = w.pages.get(id);
  if (
    !p ||
    !canMove(w, db, p) ||
    !confirm(
      "Move " +
        p.title +
        " into " +
        db.title +
        "? Its location and inherited access may change.",
    )
  )
    return;
  p.parentId = db.id;
  w.commit(p);
  window.dispatchEvent(new Event("page-tree"));
  window.dispatchEvent(new Event("property-update"));
}
export function allowDrop(
  host: HTMLElement,
  w: Workspace,
  db: Page,
  draw: () => void,
) {
  host.ondragover = (e) => {
    if (e.dataTransfer?.types.includes(pageDrag)) {
      host.dataset.dropHint = db.database!.explicitOnly
        ? "Add to collection"
        : "Move here";
      e.preventDefault();
      e.stopPropagation();
    }
  };
  host.ondragleave = () => delete host.dataset.dropHint;
  host.ondrop = (e) => {
    delete host.dataset.dropHint;
    const id = e.dataTransfer?.getData(pageDrag);
    if (!id || !w.editable(db)) return;
    e.preventDefault();
    e.stopPropagation();
    if (
      id === db.id ||
      !(entry(w, id) || w.list.some((p) => p.id === id && !p.boardOnly))
    )
      return;
    if (!db.database!.explicitOnly) {
      moveHere(w, db, id);
      draw();
      return;
    }
    link(db.database!, id);
    saveEntries(w, db);
    draw();
  };
}
export function editLocal(
  root: HTMLElement,
  w: Workspace,
  db: Page,
  row: Membership,
  f: Field,
  title: string,
  refresh: () => void,
) {
  const v = row.values[f.id] ?? f.fallback;
  const disabled = !w.editable(db) || row.source.startsWith("restricted:");
  function save(value: unknown) {
    if (disabled) return;
    setLocal(db.database!, row, f, value);
    saveEntries(w, db);
    refresh();
  }
  const multi = f.kind === "tags" || f.kind === "relation";
  const control =
    multi || f.kind === "select"
      ? document.createElement("select")
      : document.createElement("input");
  control.className = "entryValue";
  control.ariaLabel = f.name + " · " + title;
  control.disabled = disabled;
  if (control instanceof HTMLSelectElement) {
    control.multiple = multi;
    const choices =
      f.kind === "relation"
        ? w.list.filter((p) => !p.boardOnly).map((p) => [p.id, p.title])
        : f.options.map((x) => [x, x]);
    if (!multi) control.add(new Option("—", ""));
    for (const [id, label] of choices)
      control.add(
        new Option(
          label,
          id,
          false,
          Array.isArray(v) ? v.includes(id) : v === id,
        ),
      );
    control.onchange = () =>
      save(
        multi
          ? [...control.selectedOptions].map((o) => o.value)
          : control.value,
      );
  } else {
    control.type = f.kind === "check" ? "checkbox" : f.kind;
    control.checked = v === true;
    if (f.kind !== "check") control.value = String(v ?? "");
    if (f.kind === "number") {
      control.step = String(f.step ?? "any");
      if (f.min !== undefined) control.min = String(f.min);
      if (f.max !== undefined) control.max = String(f.max);
    }
    control.onchange = () => {
      if (!control.reportValidity()) return;
      save(
        f.kind === "check"
          ? control.checked
          : f.kind === "number"
            ? control.value
              ? control.valueAsNumber
              : null
            : control.value,
      );
    };
  }
  root.append(control);
}
export function rowMenu(
  root: HTMLElement,
  w: Workspace,
  db: Page,
  row: Membership,
  refresh: () => void,
  open?: (p: Page) => void,
) {
  const actions: Action[] = [];
  if (row.implicit || !w.editable(db) || row.source.startsWith("restricted:"))
    return actions;
  const data = db.database!;
  function valid() {
    return (
      w.editable(db) &&
      w.pages.get(db.id) === db &&
      db.database === data &&
      data.entries?.includes(row)
    );
  }
  const type =
    w.pages.get(row.source)?.typeId ?? entry(w, row.source)?.typeId ?? "";
  const item = isType(type, "core.item");
  function give() {
    const targets = w.list.filter(
      (p) =>
        p !== db &&
        w.editable(p) &&
        p.database?.explicitOnly &&
        p.database.localFields?.some((f) => f.id === "local.quantity"),
    );
    if (!targets.length)
      return alert("No editable recipient. Ask the GM to give this item.");
    const dialog = document.createElement("dialog"),
      select = document.createElement("select"),
      qty = document.createElement("input");
    select.ariaLabel = "Recipient";
    for (const p of targets) select.add(new Option(p.title, p.id));
    qty.type = "number";
    qty.min = "1";
    qty.max = String(row.values["local.quantity"] ?? 1);
    qty.value = "1";
    qty.ariaLabel = "Quantity";
    dialog.append(select, qty);
    button(dialog, "Give", () => {
      const dest = targets.find((p) => p.id === select.value);
      if (
        !dest ||
        !valid() ||
        w.pages.get(dest.id) !== dest ||
        !w.editable(dest) ||
        !transfer(data, dest.database!, row, qty.valueAsNumber)
      )
        return alert("Check quantity and recipient. No items transferred.");
      w.commitTogether([db, dest]);
      dialog.close();
      refresh();
      window.dispatchEvent(new Event("property-update"));
    });
    button(dialog, "Cancel", () => dialog.close());
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }

  function customize() {
    const ref = entry(w, row.source),
      source = w.pages.get(row.source);
    const copy = ref?.copy?.(w) ?? (source && w.duplicate(source));
    if (!copy) return;
    row.source = copy.id;
    saveEntries(w, db);
    refresh();
    window.dispatchEvent(new Event("page-tree"));
    open?.(copy);
    return;
  }

  function remove() {
    const at = data.entries!.indexOf(row);
    removeEntry(data, row);
    saveEntries(w, db);
    refresh();
    window.dispatchEvent(
      new CustomEvent("entry-removed", {
        detail: () => {
          if (
            !w.editable(db) ||
            w.pages.get(db.id) !== db ||
            data !== db.database ||
            data.entries!.some((e) => e.id === row.id) ||
            !(w.pages.has(row.source) || entry(w, row.source))
          )
            return false;
          data.entries!.splice(at, 0, row);
          data.excluded = data.excluded?.filter((id) => id !== row.source);
          saveEntries(w, db);
          refresh();
          return true;
        },
      }),
    );
  }
  const add = (label: string, run: () => void) =>
    actions.push({
      label,
      run: () => {
        if (valid()) run();
      },
    });
  if (
    item &&
    data.explicitOnly &&
    data.localFields?.some((f) => f.id === "local.quantity")
  )
    add("Give to…", give);
  if (
    w.referee &&
    (entry(w, row.source)?.copy || w.pages.get(row.source)?.parentId)
  )
    add("Customize", customize);
  add("Duplicate entry", () => {
    link(data, row.source, row.values);
    saveEntries(w, db);
    refresh();
  });
  add("Replace source", () => pickEntry(w, db, refresh, row));
  add(
    item && db.typeId === "five.pc"
      ? "Remove from inventory"
      : "Remove from collection",
    remove,
  );
  const menu = document.createElement("select");
  menu.className = "entryActions";
  menu.ariaLabel = "Entry actions";
  menu.add(new Option("⋯"));
  for (const a of actions) menu.add(new Option(a.label));
  menu.onchange = () => {
    const a = actions[menu.selectedIndex - 1];
    menu.selectedIndex = 0;
    a?.run();
  };
  root.append(menu);
  root.oncontextmenu = (e) => contextMenu(e, actions);
  return actions;
}
export function dropField(data: Database, id: string) {
  data.localFields = data.localFields!.filter((f) => f.id !== id);
  for (const row of data.entries ?? []) delete row.values[id];
  for (const v of data.views) {
    v.columns = v.columns.filter((k) => k !== id);
    v.rules = v.rules.filter((r) => r.key !== id);
    if (v.sort === id) v.sort = "title";
  }
}
