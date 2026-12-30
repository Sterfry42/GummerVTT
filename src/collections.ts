import { searchIndex } from "./searchTerms.ts";
import { searchField } from "./controls";
import { ask, confirmAction } from "./popup";
import { face } from "./identity";
import { contextMenu, pickAction } from "./commands";
import { rowSelection } from "./rowSelection";
import {
  allowDrop,
  calculated,
  dropField,
  editLocal,
  pickEntry,
  saveEntries,
} from "./entryUI";
import { addMember, upgrade } from "./membership";
import { isType } from "./packages/policy";
import { referenceDrag } from "./references";
import { allowCustomization, captureSheet } from "./sections";
import {
  defaultType,
  entryDefaults,
  viewType,
  creationTypes,
  quantity,
  backlinks,
  display,
  builtins,
  install,
  kinds,
  newView,
  queryRows,
  type Field,
  type Rule,
  type SavedView,
} from "./catalog";
import {
  uid,
  types,
  definition,
  walk,
  type Page,
  type Doc,
} from "./packages/registry";
import { assetId, type Workspace } from "./storage";
import { url } from "./view";
import {
  modal,
  $,
  input,
  click,
  dialog,
  notify,
  formats,
  pick,
  readImage,
} from "./tabletop";
import {
  createElement,
  Columns3,
  ArrowUpDown,
  Filter,
  PanelsTopLeft,
  Settings2,
  LayoutGrid,
  Table2,
  Plus,
  Link2,
  ImagePlus,
  Database,
  Ellipsis,
  ChevronRight,
} from "lucide";

const glyph = {
  Columns3,
  ArrowUpDown,
  Filter,
  PanelsTopLeft,
  Settings2,
  LayoutGrid,
  Table2,
  Plus,
  Link2,
  ImagePlus,
  Database,
  Ellipsis,
  ChevronRight,
};
type Open = (p: Page, blockId?: string) => void;
function el<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  cls = "",
  text = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  host.append(node);
  return node;
}
function btn(
  host: HTMLElement,
  title: string,
  fn: () => void,
  icon?: keyof typeof glyph,
  label = title,
) {
  const b = el(host, "button", "", "");
  b.type = "button";
  b.title = title;
  b.setAttribute(
    "aria-label",
    label && label !== title ? label + " · " + title : title,
  );
  if (icon) b.append(createElement(glyph[icon], { width: 16, height: 16 }));
  if (label) el(b, "span", "", label);
  b.onclick = fn;
  return b;
}
function options(
  parent: HTMLElement,
  name: string,
  pairs: string[][],
  value = "",
) {
  const s = el(parent, "select");
  s.setAttribute("aria-label", name);
  for (const [key, text] of pairs) s.add(new Option(text, key));
  if ([...s.options].some((o) => o.value === value)) s.value = value;
  return s;
}
const choices = (items: string[]) => items.map((i) => [i, i]);
function box(title: string, save: () => void, submit = "Save") {
  modal(
    title,
    '<div id="inputs"></div><button id="apply" class="accent"></button>',
    save,
  );
  $("apply").textContent = submit;
  return $("inputs");
}
function label(root: HTMLElement, text: string) {
  return el(root, "label", "fieldLabel", text);
}
function fieldName(root: HTMLElement, name: string, value = "") {
  const s = el(label(root, name), "input");
  s.value = value;
  s.required = true;
  s.pattern = ".*\\S.*";
  s.maxLength = 60;
  return s;
}
const pageOptions = (w: Workspace) => w.list.map((p) => [p.id, p.title]);
function makeField(
  w: Workspace,
  use: (f: Field) => void,
  existing?: Field,
  local?: Field[],
  localDB?: Page["database"],
) {
  const root = box(existing ? "Edit property" : "New property", () => {
    const title = name.value.trim();
    if (
      (local ?? w.schema.fields).some(
        (f) => f !== existing && f.name.toLowerCase() === title.toLowerCase(),
      )
    ) {
      name.setCustomValidity("Use a unique property name");
      name.reportValidity();
      return;
    }
    const opts = Array.from(
      new Set(
        values.value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
    const f: Field = existing ?? {
      id: (local ? "local." : "") + uid(),
      name: title,
      kind: kind.value as Field["kind"],
      options: [],
    };
    if (
      local &&
      existing &&
      ["select", "tags"].includes(existing.kind) &&
      localDB?.entries?.some((e) => {
        const v = e.values[existing.id];
        return (Array.isArray(v) ? v : [v]).some(
          (x) => x && !opts.includes(String(x)),
        );
      })
    ) {
      notify("Keep choices that are still in use");
      return;
    }
    f.name = title;
    f.options = opts;
    f.counted = kind.value === "relation" && count.checked;
    if (!existing) (local ?? w.schema.fields).push(f);
    if (local && fallback) {
      if (f.kind === "check") f.fallback = fallback.checked;
      if (f.kind === "number")
        f.fallback = fallback.value ? fallback.valueAsNumber : undefined;
    } else {
      w.saveSchema();
      w.commit();
    }
    dialog.close();
    use(f);
  });
  const name = fieldName(root, "Property name", existing?.name);
  name.oninput = () => name.setCustomValidity("");
  const kind = options(
    label(root, "Format"),
    "Format",
    Object.entries(kinds),
    existing?.kind,
  );
  kind.disabled = !!existing;
  const defaultLabel =
    local && !existing?.reserved
      ? label(root, "Default for blank entries")
      : undefined;
  const fallback = defaultLabel ? el(defaultLabel, "input") : undefined;
  if (fallback) {
    fallback.type = existing?.kind === "check" ? "checkbox" : "number";
    fallback.step = "any";
    fallback.checked = existing?.fallback === true;
    if (typeof existing?.fallback === "number")
      fallback.value = String(existing.fallback);
  }
  const countLabel = label(root, "Track quantity for each linked page");
  const count = el(countLabel, "input");
  count.type = "checkbox";
  count.checked = !!existing?.counted;
  const wrap = label(root, "Choices, separated by commas");
  const values = el(wrap, "input");
  values.value = existing?.options.join(", ") ?? "";
  const change = () => {
    if (defaultLabel && fallback) {
      defaultLabel.hidden = !["check", "number"].includes(kind.value);
      fallback.type = kind.value === "check" ? "checkbox" : "number";
    }
    countLabel.hidden = !!local || kind.value !== "relation";
    wrap.hidden = !["select", "tags"].includes(kind.value);
    values.required = !wrap.hidden;
    values.pattern = ".*[^,\\s].*";
  };
  kind.onchange = change;
  change();
  name.focus();
}
function attachField(w: Workspace, add: (f: Field) => void) {
  if (!w.schema.fields.length) {
    if (w.referee) makeField(w, add);
    else notify("Ask the GM to define a property first");
    return;
  }
  modal("Add property", '<div id="pickField"></div>');
  const host = $("pickField");
  if (w.referee) btn(host, "New property", () => makeField(w, add), "Plus");
  for (const f of w.schema.fields)
    btn(host, f.name + " · " + kinds[f.kind], () => {
      dialog.close();
      add(f);
    });
}
function editValue(w: Workspace, p: Page, f: Field, refresh: () => void) {
  const prior = p.properties[f.id];
  const root = box("Edit property", () => {
    p.properties[f.id] = get();
    done();
  });
  const done = () => {
    dialog.close();
    w.commit(p);
    refresh();
    window.dispatchEvent(new Event("property-update"));
  };
  el(root, "b", "", p.title + " · " + f.name);
  let get: () => unknown;
  if (f.kind === "tags" || f.kind === "relation") {
    const pairs =
      f.kind === "relation"
        ? pageOptions(w).filter(([id]) => id !== p.id)
        : choices(f.options);
    const selected = new Set<string>(Array.isArray(prior) ? prior : []);
    const counts = new Map<string, HTMLInputElement>();
    const search = el(root, "input");
    search.placeholder = "Filter choices";
    const list = el(root, "div", "choices");
    for (const id of selected)
      if (!pairs.some(([k]) => k === id))
        pairs.push([id, f.kind === "tags" ? id : "Missing page"]);
    for (const [key, title] of pairs) {
      const group = el(list, "div", "choice");
      const line = el(group, "label", "", title);
      const cb = el(line, "input");
      cb.type = "checkbox";
      cb.checked = selected.has(key);
      if (f.counted) {
        const count = el(group, "input");
        count.type = "number";
        count.min = "1";
        count.required = true;
        count.disabled = !cb.checked;
        count.value = String(p.quantities?.[f.id]?.[key] ?? 1);
        count.setAttribute("aria-label", "Quantity of " + title);
        counts.set(key, count);
      }
      cb.onchange = () => {
        if (cb.checked) selected.add(key);
        else selected.delete(key);
        const n = counts.get(key);
        if (n) n.disabled = !cb.checked;
      };
    }
    search.oninput = () => {
      const match = searchIndex(search.value, w);
      for (const item of list.querySelectorAll<HTMLElement>(".choice"))
        item.hidden = match(item.textContent ?? "") < 0;
    };
    get = () => {
      if (f.counted) {
        p.quantities ??= {};
        p.quantities[f.id] = Object.fromEntries(
          Array.from(selected).map((id) => [id, counts.get(id)!.valueAsNumber]),
        );
      }
      return Array.from(selected);
    };
  } else if (f.kind === "select") {
    const select = options(
      root,
      f.name,
      [["", "No selection"], ...choices(f.options)],
      String(prior),
    );
    get = () => select.value || null;
  } else {
    const control = el(root, "input");
    control.setAttribute("aria-label", f.name);
    control.type = f.kind === "check" ? "checkbox" : f.kind;
    control.step = "any";
    if (f.kind === "check") control.checked = prior === true;
    else control.value = String(prior ?? "");
    control.focus();
    get = () =>
      f.kind === "check"
        ? control.checked
        : !control.value
          ? null
          : f.kind === "number"
            ? control.valueAsNumber
            : control.value;
  }
  btn(root, "Remove from page", async () => {
    const required =
      definition(p).sheet?.fields.some((field) => field.id === f.id) ||
      w.schema.templates.find((t) => t.id === p.typeId)?.fields.includes(f.id);
    const valid = () =>
      w.editable(p) && w.pages.get(p.id) === p && root.isConnected;
    if (
      required &&
      !(await allowCustomization(p, f.name, confirmAction, valid))
    )
      return;
    if (!valid()) return;
    delete p.properties[f.id];
    if (p.quantities) delete p.quantities[f.id];
    done();
  }).className = "danger";
  if (w.referee)
    btn(
      root,
      "Edit property definition",
      () =>
        makeField(
          w,
          () => {
            w.commit();
            refresh();
          },
          f,
        ),
      "Settings2",
    );
}
function chips(w: Workspace, host: HTMLElement, p: Page, f: Field, open: Open) {
  const value = p.properties[f.id];
  if (
    value == null ||
    value === "" ||
    (Array.isArray(value) && !value.length)
  ) {
    el(host, "span", "emptyCell", "—");
    return;
  }
  if (f.kind === "relation" && Array.isArray(value)) {
    for (const key of value) {
      const other = w.pages.get(key);
      if (other)
        btn(
          host,
          other.title,
          () => open(other),
          "Link2",
          other.title + quantity(p, f, key),
        ).className = "relation";
      else el(host, "span", "emptyCell", "Missing page");
    }
  } else if (["select", "tags"].includes(f.kind)) {
    for (const text of Array.isArray(value) ? value : [value])
      el(
        host,
        "span",
        "tag t" + (Math.max(0, f.options.indexOf(String(text))) % 5),
        String(text),
      );
  } else el(host, "span", "", display(w, p, f.id));
}
function propertyCell(
  w: Workspace,
  root: HTMLElement,
  p: Page,
  f: Field,
  open: Open,
  refresh: () => void,
) {
  const editable = w.editable(p) && w.schema.fields.includes(f);
  const wrap = el(root, "div", "cell");
  const edit = () => editValue(w, p, f, refresh);
  if (
    f.kind === "relation" &&
    Array.isArray(p.properties[f.id]) &&
    (p.properties[f.id] as string[]).length
  ) {
    chips(w, wrap, p, f, open);
    if (editable) btn(wrap, "Edit " + f.name, edit, "Ellipsis", "");
  } else if (editable) {
    const b = btn(wrap, "Edit " + f.name, edit, undefined, "");
    chips(w, b, p, f, open);
    b.setAttribute("aria-label", "Edit " + f.name + " · " + b.textContent);
  } else el(wrap, "span", "", display(w, p, f.id));
}
export function details(root: HTMLElement, w: Workspace, p: Page, open: Open) {
  const draw = () => {
    const expanded = root.querySelector(".inbound:not([hidden])");
    root.replaceChildren();
    const bar = el(root, "div", "infoBar");
    const hits = backlinks(w, p.id);
    const links = el(root, "div", "inbound");
    links.hidden = !expanded;
    if (w.editable(p) && (w.referee || w.schema.fields.length))
      btn(
        bar,
        "Add property",
        () => attachField(w, (f) => editValue(w, p, f, draw)),
        "Plus",
      );
    btn(
      bar,
      hits.length + " backlink" + (hits.length === 1 ? "" : "s"),
      () => (links.hidden = !links.hidden),
      "Link2",
    );
    if (w.editable(p))
      btn(
        bar,
        p.cover ? "Change cover" : "Add cover",
        () =>
          pick(formats, async (file) => {
            const image = await readImage(file);
            p.cover = assetId(image);
            w.commit(p);
            draw();
          }),
        "ImagePlus",
      );
    if (p.cover) {
      const img = el(root, "img", "cover");
      img.src = url(p.cover);
      img.alt = "Page cover";
      root.prepend(img);
      if (w.editable(p))
        btn(
          bar,
          "Remove cover",
          () => {
            delete p.cover;
            w.commit(p);
            draw();
          },
          undefined,
          "×",
        );
    }
    if (!hits.length)
      el(
        links,
        "div",
        "emptyCell",
        "Mention this page with @ to create a backlink.",
      );
    for (const hit of hits) {
      const row = btn(links, hit.page.title, () => open(hit.page, hit.blockId));
      el(row, "small", "", hit.label + " · " + hit.context);
    }
    propertyRows(root, w, p, open, draw);
  };
  draw();
}

export function propertyRows(
  root: HTMLElement,
  w: Workspace,
  p: Page,
  open: Open,
  draw: () => void,
) {
  for (const f of w.schema.fields) {
    if (!(f.id in p.properties)) continue;
    const row = el(root, "div", "propertyRow");
    el(row, "span", "", f.name);
    propertyCell(w, row, p, f, open, draw);
  }
}
export function saveType(w: Workspace, page: Page) {
  const root = box(
    "Save as page type",
    () => {
      if (
        [...types.values()].some(
          (t) => t.label.toLowerCase() === name.value.trim().toLowerCase(),
        )
      ) {
        name.setCustomValidity("Choose a unique type name");
        name.reportValidity();
        return;
      }
      const base = definition(page).sheet;
      const t = {
        sheet: base?.document
          ? captureSheet(w.docs.get(page.id)!, base, name.value.trim())
          : undefined,
        notesId: w.notesFor(page)?.id,
        id: "custom." + uid(),
        name: name.value.trim(),
        doc: structuredClone(w.docs.get(page.id)!),
        fields: Object.keys(page.properties),
      };
      w.schema.templates.push(t);
      install(t);
      w.saveSchema();
      if (apply.checked) page.typeId = t.id;
      w.commit(page);
      dialog.close();
      window.dispatchEvent(new Event("refresh-page"));
      notify("Type available in New page");
    },
    "Save type",
  );
  const name = fieldName(root, "Type name");
  el(
    root,
    "small",
    "",
    "New pages get independent blocks and empty properties. Character types use the current table headings and labels. Player Notes gets a fresh database. Other embeds stay linked.",
  );
  const apply = el(label(root, "Apply to this page"), "input");
  apply.type = "checkbox";
  apply.checked =
    !page.database && !page.boardId && page.typeId !== "core.campaign";
  apply.disabled = !apply.checked;
  name.oninput = () => name.setCustomValidity("");
  name.focus();
}
function viewSettings(
  w: Workspace,
  db: Page,
  v: SavedView,
  refresh: () => void,
) {
  const views = db.database!.views,
    draft = structuredClone(v);
  const root = box(
    "View settings",
    () => {
      db.database!.defaultType = defaultChoice.value || undefined;
      db.database!.directOnly = !nested.checked;
      draft.name = name.value.trim();
      draft.scope = scope.value;
      draft.sort = sort.value;
      draft.desc = direction.value === "desc";
      Object.assign(v, draft);
      saveEntries(w, db);
      dialog.close();
      refresh();
    },
    "Save view",
  );
  const name = fieldName(root, "View name", draft.name);
  const defaultChoice = options(
    label(root, "Default new page"),
    "Default new page",
    [["", "Automatic"], ...creationTypes(w).map(([id, t]) => [id, t.label])],
    db.database!.defaultType,
  );
  const current = db.database!.defaultType;
  if (current && ![...defaultChoice.options].some((o) => o.value === current))
    defaultChoice.add(
      new Option(
        (types.get(current)?.label ?? current) + " (current)",
        current,
        true,
        true,
      ),
    );
  const nested = el(label(root, "Include nested pages"), "input");
  nested.type = "checkbox";
  nested.checked = !db.database!.directOnly;
  el(
    root,
    "small",
    "",
    "Creation defaults and nested membership apply to the entire database.",
  );

  const scope = options(
    label(root, "Pages from"),
    "Source",
    [
      [
        "children",
        db.database!.explicitOnly ? "Collection entries" : "Database children",
      ],
      ["workspace", "Entire workspace"],
      ...pageOptions(w)
        .filter(([id]) => id !== db.id)
        .map(([k, t]) => [k, "Inside " + t]),
    ],
    draft.scope,
  );
  if (v.collection) {
    scope.disabled = true;
    nested.disabled = true;
  }
  const fields = [
    ...builtins,
    ...w.schema.fields,
    ...(db.database!.localFields ?? []).map((f) => ({
      ...f,
      name: "Local · " + f.name,
    })),
    ...calculated(),
  ];
  const all = fields.map((f) => [f.id, f.name]);
  const sort = options(label(root, "Sort by"), "Sort by", all, v.sort);
  const direction = options(
    root,
    "Direction",
    [
      ["asc", "Ascending"],
      ["desc", "Descending"],
    ],
    v.desc ? "desc" : "asc",
  );
  el(root, "b", "", "Filters · match all");
  const group = el(root, "div", "rules");
  function draw() {
    group.replaceChildren();
    draft.rules.forEach((rule, i) => {
      const row = el(group, "div", "criterion");
      const f = fields.find((f) => f.id === rule.key) ?? builtins[0];
      const prop = options(row, "Filter property", all, rule.key);
      prop.onchange = () => {
        rule.key = prop.value;
        rule.op = "eq";
        rule.value = "";
        draw();
      };
      const ops = [
        ["eq", "Is"],
        ["neq", "Is not"],
        ["contains", "Contains"],
        ["empty", "Is empty"],
        ["filled", "Has value"],
      ];
      if (["date", "number"].includes(f.kind))
        ops.push(["gt", "Greater than"], ["lt", "Less than"]);
      const op = options(row, "Operator", ops, rule.op);
      op.onchange = () => {
        rule.op = op.value;
        rule.value = "";
        draw();
      };
      if (!["empty", "filled"].includes(rule.op)) {
        const pairs =
          f.id === "type"
            ? [...types].map(([id, t]) => [id, t.label])
            : f.kind === "relation"
              ? pageOptions(w)
              : f.kind === "check"
                ? [
                    ["true", "Yes"],
                    ["false", "No"],
                  ]
                : choices(f.options);
        const val =
          pairs.length && rule.op !== "contains"
            ? options(row, "Filter value", pairs, rule.value)
            : el(row, "input");
        if (val instanceof HTMLInputElement) {
          val.type =
            ["number", "date"].includes(f.kind) && rule.op !== "contains"
              ? f.kind
              : "text";
          val.value = rule.value;
          val.step = "any";
          val.placeholder = "Value";
        }
        val.required = true;
        val.setAttribute("aria-label", "Filter value");
        rule.value = val.value;
        val.oninput = () => (rule.value = val.value);
      }
      btn(
        row,
        "Remove filter",
        () => {
          draft.rules.splice(i, 1);
          draw();
        },
        undefined,
        "×",
      );
    });
  }
  draw();
  btn(
    root,
    "Add filter",
    () => {
      draft.rules.push({ key: "type", op: "eq", value: "" });
      draw();
    },
    "Plus",
  );
  el(root, "b", "", "Visible properties");
  const cols = el(root, "div", "choices");
  for (const f of fields.slice(1)) {
    const cb = el(el(cols, "label", "", f.name), "input");
    cb.type = "checkbox";
    cb.checked = draft.columns.includes(f.id);
    cb.onchange = () =>
      (draft.columns = cb.checked
        ? [...draft.columns, f.id]
        : draft.columns.filter((id) => id !== f.id));
  }
  if (views.length > 1)
    btn(root, "Delete view only", async () => {
      if (
        !(await confirmAction(
          "Remove this view? Its pages will stay in the workspace.",
        )) ||
        !w.editable(db) ||
        w.pages.get(db.id) !== db ||
        !views.includes(v) ||
        views.length < 2
      )
        return;
      views.splice(views.indexOf(v), 1);
      saveEntries(w, db);
      dialog.close();
      refresh();
    }).className = "danger";
}
function cover(w: Workspace, p: Page) {
  if (p.cover) return url(p.cover);
  let image = "";
  walk(w.docs.get(p.id)!, (n) => {
    if (!image && n.type === "image" && n.attrs?.src) image = url(n.attrs.src);
  });
  return image || url(w.boards.get(p.boardId ?? "")?.background ?? "");
}
export function collection(
  host: HTMLElement,
  w: Workspace,
  db: Page,
  open: Open,
  inline = false,
  pinned?: string,
  sourceId: (p: Page) => string | undefined = (p) => p.id,
) {
  function bindRow(link: HTMLElement, p: Page, instance: boolean) {
    if (data.explicitOnly) {
      const glyph = document.createElement("span");
      glyph.textContent = instance ? "ⓘ " : "↗ ";
      glyph.setAttribute("role", "img");
      glyph.ariaLabel = glyph.title = instance ? "Instance" : "Link";
      link.prepend(glyph);
    }
    if (instance) return;
    if (!p.boardOnly) referenceDrag(link, sourceId(p) ?? p.id);
  }
  const selection = rowSelection();
  let data = db.database!;
  upgrade(data);
  const field = (id: string) =>
    data.localFields?.find((f) => f.id === id) ??
    w.field(id) ??
    (id.startsWith("stat.")
      ? ({
          name: id.slice(5),
          id,
          kind: "number" as const,
          options: [],
        } as Field)
      : calculated().find((f) => f.id === id));
  if (w.editable(db))
    allowDrop(
      host,
      w,
      db,
      draw,
      () => data.views.find((v) => v.id === current) ?? data.views[0],
    );
  let current = pinned ?? w.layout.selected?.[db.id],
    query = "";
  function choose(v: SavedView) {
    selection.clear();
    current = v.id;
    if (!inline) {
      w.layout.selected ??= {};
      w.layout.selected[db.id] = current;
      w.commit();
    }
    draw();
    host.querySelector<HTMLButtonElement>(".viewTabs .picked")?.focus();
  }
  function draw() {
    const scrollLeft = host.querySelector(".resultRows")?.scrollLeft ?? 0;
    const tabScroll = host.querySelector(".viewTabs")?.scrollLeft ?? 0;
    const focusSearch =
      host.querySelector(".dbTools input") === document.activeElement;
    host.replaceChildren();
    data = db.database!;
    upgrade(data);
    host.classList.add("collection");
    host.classList.toggle("readOnlyDb", !w.editable(db));
    const v = data.views.find((item) => item.id === current) ?? data.views[0];
    const manage =
      w.editable(db) && (w.referee || !("right" in db) || db.right === "owner");
    const tabs = el(host, "div", "viewTabs");
    if (inline) btn(tabs, db.title, () => open(db), "Database");
    for (const view of data.views) {
      if (inline && v.collection && view.collection !== v.collection) continue;
      const tab = btn(
        tabs,
        view.name,
        () => choose(view),
        view.layout === "gallery" ? "LayoutGrid" : "Table2",
      );
      tab.classList.toggle("picked", view === v);
      tab.setAttribute("aria-pressed", String(view === v));
    }
    if (manage)
      btn(
        tabs,
        "New view",
        () => {
          const root = box(
            "New view",
            () => {
              const copy = {
                ...structuredClone(v),
                name: name.value.trim(),
                id: uid(),
                layout: layout.value as SavedView["layout"],
              };
              if (!keep.checked) copy.rules = [];
              data.views.push(copy);
              saveEntries(w, db);
              dialog.close();
              choose(copy);
            },
            "Create view",
          );
          const name = fieldName(root, "View name");
          const layout = options(
            label(root, "Layout"),
            "Layout",
            [
              ["table", "Table"],
              ["gallery", "Gallery"],
            ],
            v.layout,
          );
          const keep = el(label(root, "Copy current filters"), "input");
          keep.type = "checkbox";
          name.focus();
        },
        "Plus",
        "",
      );
    const tools = el(host, "div", "dbTools");
    const search = searchField(tools, "Search rows", (value) => {
      query = value;
      update();
    });
    search.value = query;
    if (manage)
      btn(
        tools,
        "View settings",
        () => viewSettings(w, db, v, draw),
        "Filter",
        v.rules.length ? "Settings · " + v.rules.length : "Settings",
      );
    if (manage)
      btn(
        tools,
        "Switch layout",
        () => {
          v.layout = v.layout === "table" ? "gallery" : "table";
          saveEntries(w, db);
          draw();
        },
        v.layout === "table" ? "LayoutGrid" : "Table2",
        "",
      );
    if (w.editable(db)) {
      const base = viewType(v) ?? "";
      const verb = !data.explicitOnly
        ? "Move here"
        : base === "core.item"
          ? "Add item"
          : base === "five.spell"
            ? "Add spell"
            : "Add existing";
      if (data.explicitOnly || w.referee)
        btn(
          tools,
          verb,
          () =>
            pickEntry(
              w,
              db,
              draw,
              undefined,
              base,
              open,
              defaultType(w, db, v),
              v,
            ),
          "Plus",
          verb,
        );
      if (manage)
        btn(
          tools,
          "Add column",
          () => {
            const root = box("Columns", () => dialog.close(), "Done");
            const save = () => {
              saveEntries(w, db);
              dialog.close();
              draw();
            };
            const show = (f: Field) => {
              if (!v.columns.includes(f.id)) v.columns.push(f.id);
              save();
            };
            if (w.referee || w.schema.fields.length)
              btn(root, "From the page · shared everywhere", () => {
                dialog.close();
                attachField(w, show);
              });
            btn(
              root,
              data.explicitOnly
                ? "In this collection · only this entry"
                : "In this database · only this row",
              () => {
                dialog.close();
                makeField(w, show, undefined, data.localFields);
              },
            );
            btn(root, "Statistic from each page", async () => {
              const name = (
                await ask("Statistic name (first matching row on each page)")
              )?.trim();
              if (name) show(field("stat." + name)!);
            });
            btn(root, "Calculated property · read only", () =>
              pickAction(
                "Calculated property",
                calculated().map((f) => ({
                  id: "column." + f.id,
                  label: f.name,
                  run: () => show(f),
                })),
              ),
            );
            for (const f of data.localFields!) {
              const line = el(root, "div", "entryChoice");
              btn(line, f.name, () => show(f));
              btn(line, "Edit", () => {
                dialog.close();
                makeField(w, save, f, data.localFields, data);
              });
              if (!f.reserved)
                btn(line, "Remove", async () => {
                  if (
                    !data.entries!.some((e) => Object.hasOwn(e.values, f.id)) ||
                    (await confirmAction(
                      "Remove " + f.name + " and all its entry values?",
                    ))
                  ) {
                    if (
                      !w.editable(db) ||
                      w.pages.get(db.id) !== db ||
                      !data.localFields?.includes(f)
                    )
                      return;
                    dropField(data, f.id);
                    save();
                  }
                });
            }
            el(root, "b", "", "Column order");
            for (const [i, id] of v.columns.entries())
              if (i)
                btn(root, "↑ " + (field(id)?.name ?? id), () => {
                  v.columns.splice(i, 1);
                  v.columns.splice(i - 1, 0, id);
                  save();
                });
          },
          "Columns3",
          "",
        );
    }
    if (w.referee || w.personalParent(db.id))
      btn(
        tools,
        "Add page",
        () => {
          const root = box(
            "Add page",
            () => {
              const parent =
                v.scope === "children" || v.scope === "workspace"
                  ? db.id
                  : v.scope;
              if (!w.pages.has(parent)) {
                notify("Select an existing source first");
                return;
              }
              const p = w.create(type.value, name.value.trim(), parent);
              for (const id of v.columns)
                if (w.schema.fields.some((f) => f.id === id))
                  p.properties[id] ??= null;
              for (const r of v.rules)
                if (r.op === "eq") {
                  const f = w.schema.fields.find((f) => f.id === r.key);
                  if (f)
                    p.properties[r.key] = ["relation", "tags"].includes(f.kind)
                      ? [r.value]
                      : f.kind === "check"
                        ? r.value === "true"
                        : f.kind === "number"
                          ? Number(r.value)
                          : r.value;
                }
              let subject = p;
              if (data.explicitOnly) {
                const row = addMember(
                  w,
                  data,
                  p.id,
                  entryDefaults(data, v, p.typeId),
                );
                subject = row.instance ?? p;
                saveEntries(w, db);
              } else w.commit(p);
              dialog.close();
              draw();
              window.dispatchEvent(new Event("page-tree"));
              open(subject);
            },
            "Create page",
          );
          const name = fieldName(root, "Page title");
          const type = options(
            label(root, "Type"),
            "Type",
            creationTypes(w).map(([id, t]) => [id, t.label]),
            defaultType(w, db, v),
          );
          name.focus();
        },
        "Plus",
        "New",
      ).className = "mint";
    const info = el(host, "div", "summary");
    const boxRows = el(host, "div", "resultRows");
    function update() {
      const find = searchIndex(query, w);
      const matches = queryRows(w, db, v).filter(
        ({ projected: p }) =>
          find(
            [
              p.title,
              ...v.columns.map((k) => display(w, p, k, data.localFields)),
            ].join(" "),
          ) >= 0,
      );
      const src =
        v.scope === "children"
          ? "Database pages"
          : v.scope === "workspace"
            ? "Workspace"
            : (w.pages.get(v.scope)?.title ?? "Missing source");
      info.textContent =
        src +
        "   /   " +
        matches.length +
        " page" +
        (matches.length === 1 ? "" : "s") +
        "   ·   " +
        field(v.sort)?.name +
        (v.desc ? " ↓" : " ↑");
      boxRows.replaceChildren();
      const fields = v.columns.map((k) => field(k)!).filter(Boolean);
      function cell(
        root: HTMLElement,
        item: (typeof matches)[number],
        f: Field,
      ) {
        if (f.appliesTo && !isType(item.page.typeId, f.appliesTo)) return;
        if (data.localFields!.includes(f))
          editLocal(root, w, db, item.row, f, item.page.title, draw);
        else if (
          f.id.startsWith("stat.") ||
          f.id.startsWith("calc.") ||
          !item.original
        )
          el(root, "span", "cell", display(w, item.projected, f.id));
        else propertyCell(w, root, item.page, f, open, draw);
      }
      function visit(item: (typeof matches)[number]) {
        if (item.original) open(item.original);
        else if (item.ref) item.ref.open(w, open);
        else if (w.editable(db)) pickEntry(w, db, draw, item.row);
      }
      const bind = selection.bind(w, db, matches, visit, draw, open);
      if (v.layout === "gallery") {
        const grid = el(boxRows, "div", "cardGrid");
        for (const item of matches) {
          const p = item.page;
          const card = el(grid, "div", "card");
          const art = item.original ? cover(w, p) : "";
          const top = btn(
            card,
            "Open " + p.title,
            () => visit(item),
            undefined,
            art ? "" : p.title[0],
          );
          top.className = "portrait";
          if (art) {
            const img = el(top, "img");
            img.src = art;
            img.alt = p.title;
          }
          const link = btn(card, p.title, () => visit(item));
          link.className = "cardName";
          bindRow(link, p, !!item.row.instance);
          bind(card, item, card);
          for (const f of fields) cell(card, item, f);
        }
      } else {
        const table = el(boxRows, "table", "records");
        const header = el(el(table, "thead"), "tr");
        for (const f of [builtins[0], ...fields]) {
          const headerButton = btn(
            el(header, "th"),
            f.name,
            () => {
              if (!manage) return;
              v.desc = v.sort === f.id && !v.desc;
              v.sort = f.id;
              saveEntries(w, db);
              draw();
            },
            undefined,
            (data.localFields?.includes(f) ? "◇ " : "") +
              f.name +
              (v.sort === f.id ? (v.desc ? " ↓" : " ↑") : ""),
          );
          if (manage)
            headerButton.oncontextmenu = (e) =>
              contextMenu(e, [
                ...[false, true].map((desc) => ({
                  label: desc ? "Sort descending" : "Sort ascending",
                  run: () => {
                    v.sort = f.id;
                    v.desc = desc;
                    saveEntries(w, db);
                    draw();
                  },
                })),
                ...(f.id === "title"
                  ? []
                  : [
                      {
                        label: "Hide column",
                        run: () => {
                          v.columns = v.columns.filter((id) => id !== f.id);
                          saveEntries(w, db);
                          draw();
                        },
                      },
                    ]),
                {
                  label: "View settings",
                  run: () => viewSettings(w, db, v, draw),
                },
              ]);
        }
        const body = el(table, "tbody");
        for (const item of matches) {
          const p = item.page;
          const tr = el(body, "tr");
          const link = btn(el(tr, "td"), p.title, () => visit(item));
          bindRow(link, p, !!item.row.instance);
          bind(tr, item, link.parentElement!);
          link.prepend(face(w, { page: p }));
          for (const f of fields) cell(el(tr, "td"), item, f);
        }
      }
      if (!matches.length)
        el(
          boxRows,
          "div",
          "emptyRows",
          query || v.rules.length
            ? "No matching pages. Try a different search or filter."
            : data.explicitOnly
              ? "Add an existing page or create one."
              : "Create a page or move one here.",
        );
    }
    update();
    tabs.scrollLeft = tabScroll;
    boxRows.scrollLeft = scrollLeft;
    if (focusSearch) search.focus({ preventScroll: true });
  }
  draw();
  if (inline) window.addEventListener("property-update", draw);
  return () => window.removeEventListener("property-update", draw);
}
