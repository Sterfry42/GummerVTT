import { searchField } from "./controls";
import { entryDefaults, type SavedView } from "./catalog";
import { popup, confirmAction, inform } from "./popup";
import { face } from "./identity";
import { contextMenu, pickAction, type Action } from "./commands";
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
  view?: SavedView,
) {
  const d = document.createElement("dialog"),
    list = document.createElement("div");
  const structural = !db.database!.explicitOnly && !replace;
  d.className = "entryPicker";
  d.ariaLabel = replace ? "Replace source" : "Add entry";
  const q = searchField(
    d,
    structural ? "Move an existing page here" : "Search pages and libraries",
    draw,
  );
  q.maxLength = 60;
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
      button(
        list,
        "Create " +
          (types.get(createType)?.label ?? "page") +
          " “" +
          title +
          "”",
        () => {
          if (!d.open || !w.editable(db) || w.pages.get(db.id) !== db) return;
          const p = w.create(createType, title, db.id);
          link(db.database!, p.id, entryDefaults(db.database!, view, p.typeId));
          saveEntries(w, db);
          d.close();
          refresh();
          window.dispatchEvent(new Event("page-tree"));
          open(p);
        },
      );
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
      const use = async (copySource = false) => {
        if (
          !d.open ||
          !w.editable(db) ||
          w.pages.get(db.id) !== db ||
          (replace &&
            !replace.implicit &&
            !db.database?.entries?.includes(replace))
        )
          return;
        if (
          !w.list.some((p) => p.id === source && !p.boardOnly) &&
          !entry(w, source)
        )
          return;
        const id = copySource && copy && w.referee ? copy().id : source;
        if (structural) {
          if (!(await movePage(w, id, db))) return;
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
        } else
          link(
            db.database!,
            id,
            entryDefaults(
              db.database!,
              view,
              w.pages.get(id)?.typeId ?? entry(w, id)?.typeId,
            ),
          );
        saveEntries(w, db);
        d.close();
        refresh();
      };
      const name = document.createElement("span");
      name.textContent = title + " · " + detail;
      const page = w.pages.get(source);
      if (page) name.prepend(face(w, { page }));
      line.append(name);
      button(line, structural ? "Move here" : replace ? "Relink" : "Link", () =>
        use(),
      );
      if (!structural && copy)
        button(line, "Independent copy", () => use(true));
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
  d.onkeydown = (e) => {
    if (e.key === "Enter" && e.target === q) {
      e.preventDefault();
      // Prefer existing results over creating a new page on Enter.
      (
        list.querySelector<HTMLButtonElement>(".entryChoice button") ??
        list.querySelector("button")
      )?.click();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const options = [q, ...list.querySelectorAll("button")];
    const i = options.findIndex((n) => n === document.activeElement);
    options[
      (i + options.length + (e.key === "ArrowDown" ? 1 : -1)) % options.length
    ].focus();
  };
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
    p.parentId !== db.id &&
    p.id !== w.scope &&
    !descendants(w.list, p.id).includes(db)
  );
}
export async function movePage(
  w: Workspace,
  id: string,
  destination: Page | null,
) {
  const p = w.pages.get(id);
  if (!p) return false;
  const original = p.parentId;
  const valid = () =>
    w.pages.get(id) === p &&
    w.list.includes(p) &&
    p.parentId === original &&
    (destination
      ? w.list.includes(destination) && canMove(w, destination, p)
      : w.referee && w.editable(p) && !w.scope && !!original);
  if (
    !valid() ||
    !(await confirmAction(
      "Move “" +
        p.title +
        "” into “" +
        (destination?.title ?? "Workspace") +
        "”? Nested pages move too. Inherited access may change.",
      "Move",
    )) ||
    !valid()
  )
    return false;
  p.parentId = destination?.id ?? null;
  w.commit(p);
  window.dispatchEvent(new Event("page-tree"));
  window.dispatchEvent(new Event("property-update"));
  return true;
}
export function allowDrop(
  host: HTMLElement,
  w: Workspace,
  db: Page,
  draw: () => void,
  activeView?: () => SavedView,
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
  host.ondrop = async (e) => {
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
      if (!(await movePage(w, id, db))) return;
      draw();
      return;
    }
    link(
      db.database!,
      id,
      entryDefaults(
        db.database!,
        activeView?.(),
        w.pages.get(id)?.typeId ?? entry(w, id)?.typeId,
      ),
    );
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
function give(
  w: Workspace,
  db: Page,
  row: Membership,
  refresh: () => void,
  preferred?: Page,
  stillValid = () => true,
) {
  const data = db.database!;
  const valid = () =>
    stillValid() &&
    w.editable(db) &&
    w.pages.get(db.id) === db &&
    db.database === data &&
    data.entries?.includes(row);
  if (!valid()) return;
  const targets = w.list.filter(
    (p) =>
      p !== db &&
      w.editable(p) &&
      p.database?.explicitOnly &&
      p.database.localFields?.some((f) => f.id === "local.quantity"),
  );
  if (!targets.length)
    return inform("No editable recipient. Ask the GM to give this item.");
  const content = document.createElement("div"),
    select = document.createElement("select"),
    qty = document.createElement("input");
  const title =
    w.pages.get(row.source)?.title ?? entry(w, row.source)?.title ?? "item";
  select.ariaLabel = "Recipient";
  for (const p of targets) select.add(new Option(p.title, p.id));
  if (preferred) {
    if (!targets.includes(preferred))
      return inform("That recipient is no longer available.");
    select.value = preferred.id;
  }
  qty.type = "number";
  qty.min = "1";
  qty.required = true;
  qty.max = String(row.values["local.quantity"] ?? 1);
  qty.value = "1";
  qty.ariaLabel = "Quantity";
  content.append(
    face(w, { page: db }),
    " From ",
    db.title,
    " to ",
    targets.length === 1 ? targets[0].title : select,
  );
  if (+qty.max > 1) content.append(" · Quantity ", qty);
  void popup({
    title: "Give " + title,
    submit: "Give",
    content,
    focus: targets.length > 1 ? select : +qty.max > 1 ? qty : undefined,
    onSubmit: () => {
      const dest = targets.find((p) => p.id === select.value);
      if (
        !dest ||
        !valid() ||
        w.pages.get(dest.id) !== dest ||
        !w.editable(dest) ||
        !dest.database?.explicitOnly ||
        !transfer(data, dest.database, row, qty.valueAsNumber)
      )
        throw Error("Check quantity and recipient. No items transferred.");
      w.commitTogether([db, dest]);
      refresh();
      window.dispatchEvent(new Event("property-update"));
    },
  });
}

// Inventory transfers act on writable page collections. An independent
// instance cannot safely use its definition's inventory as its own.
export function giveActions(
  w: Workspace,
  source: Page | undefined,
  dest: Page | undefined,
  valid: () => boolean,
  refresh: () => void,
): Action[] {
  const inventory = (p: Page) =>
    w.editable(p) &&
    p.database?.explicitOnly &&
    p.database.localFields?.some((f) => f.id === "local.quantity");
  if (
    !source ||
    !dest ||
    source === dest ||
    !inventory(source) ||
    !inventory(dest)
  )
    return [];
  const choices: Action[] = [];
  for (const row of source.database?.entries ?? []) {
    if (row.implicit || row.unresolved || row.source.startsWith("restricted:"))
      continue;
    const item = w.pages.get(row.source) ?? entry(w, row.source);
    if (!item || !isType(item.typeId, "core.item")) continue;
    choices.push({
      id: "give." + row.id,
      label: item.title,
      contextLabel: "×" + (row.values["local.quantity"] ?? 1),
      run: () => give(w, source, row, refresh, dest, valid),
    });
  }
  if (!choices.length) return [];
  return [
    {
      id: JSON.stringify(["give", source.id, dest.id]),
      label: "Give item",
      keywords: choices.map((c) => c.label),
      rank: 0,
      contextLabel: source.title + " → " + dest.title,
      permitted: () => valid() && !!inventory(source) && !!inventory(dest),
      run: () =>
        choices.length === 1
          ? choices[0].run()
          : void pickAction("Give to " + dest.title, choices),
    },
  ];
}
export function rowMenu(
  root: HTMLElement,
  w: Workspace,
  db: Page,
  row: Membership,
  refresh: () => void,
  open?: (p: Page) => void,
  standalone = true,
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
  const add = (id: string, label: string, run: () => void) =>
    actions.push({
      id,
      destructive: id === "entry.remove",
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
    add("entry.give", "Give item…", () => give(w, db, row, refresh));
  if (
    w.referee &&
    (entry(w, row.source)?.copy || w.pages.get(row.source)?.parentId)
  )
    add("entry.customize", "Customize a copy", customize);
  add("entry.duplicate", "Duplicate entry", () => {
    link(data, row.source, row.values);
    saveEntries(w, db);
    refresh();
  });
  add("entry.replace", "Replace source", () => pickEntry(w, db, refresh, row));
  add(
    "entry.remove",
    item && db.typeId === "five.pc"
      ? "Remove from inventory"
      : "Remove from collection",
    remove,
  );
  if (standalone) {
    const menu = entryButton(root);
    menu.onclick = root.oncontextmenu = (e) => contextMenu(e, actions);
  }
  return actions;
}
export function entryButton(root: HTMLElement) {
  const menu = document.createElement("button");
  menu.type = "button";
  menu.className = "entryActions";
  menu.title = menu.ariaLabel = "Entry actions";
  menu.textContent = "⋯";
  root.append(menu);
  return menu;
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
