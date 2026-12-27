import type { Workspace } from "./storage";
import { entry, lookup } from "./library";
import { definition, types, type Page } from "./packages/registry";
import type { Field, Database } from "./catalog";
import { link, removeEntry, setLocal, type Membership } from "./membership";
import { pageDrag } from "./references";
import { isType } from "./packages/policy";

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
) {
  const d = document.createElement("dialog"),
    q = document.createElement("input"),
    list = document.createElement("div");
  d.className = "entryPicker";
  d.ariaLabel = replace ? "Replace source" : "Add entry";
  q.placeholder = "Search pages and libraries";
  q.ariaLabel = q.placeholder;
  d.append(q);
  button(d, "Close", () => d.close());
  d.append(list);
  function draw() {
    list.replaceChildren();
    const term = q.value.trim().toLowerCase();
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
      button(line, replace ? "Relink" : "Link", () => use(source));
      if (copy) button(line, "Independent copy", () => use(copy().id));
    }
    for (const p of w.list
      .filter(
        (p) =>
          !p.boardOnly &&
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
export function allowDrop(
  host: HTMLElement,
  w: Workspace,
  db: Page,
  draw: () => void,
) {
  host.ondragover = (e) => {
    if (e.dataTransfer?.types.includes(pageDrag)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  host.ondrop = (e) => {
    const id = e.dataTransfer?.getData(pageDrag);
    if (!id || !w.editable(db)) return;
    e.preventDefault();
    e.stopPropagation();
    if (
      id === db.id ||
      !(entry(w, id) || w.list.some((p) => p.id === id && !p.boardOnly))
    )
      return;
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
) {
  if (!w.editable(db) || row.source.startsWith("restricted:")) return;
  const data = db.database!;
  const menu = document.createElement("select");
  menu.className = "entryActions";
  menu.ariaLabel = "Entry actions";
  for (const label of [
    "⋯",
    "Duplicate entry",
    "Replace source",
    "Remove from database",
  ])
    menu.add(new Option(label));
  if (
    w.referee &&
    !row.implicit &&
    (entry(w, row.source)?.copy || w.pages.get(row.source)?.parentId)
  )
    menu.add(new Option("Customize independent copy"));
  menu.onchange = () => {
    const action = menu.selectedIndex;
    menu.selectedIndex = 0;
    if (action === 2) return pickEntry(w, db, refresh, row);
    if (action === 4) {
      const ref = entry(w, row.source),
        source = w.pages.get(row.source);
      const copy = ref?.copy?.(w) ?? (source && w.duplicate(source));
      if (!copy) return;
      row.source = copy.id;
      saveEntries(w, db);
      refresh();
      return;
    }
    if (action === 1) {
      if (row.implicit) {
        row.implicit = false;
        if (!data.entries?.includes(row)) data.entries!.push(row);
      }
      link(data, row.source, row.values);
    } else if (action === 3) removeEntry(data, row);
    else return;
    saveEntries(w, db);
    refresh();
  };
  root.append(menu);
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
