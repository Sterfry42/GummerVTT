import { searchIndex } from "./searchTerms.ts";
import { databases, memberships, refreshRow } from "./instances.ts";
import { blocks, statistics, normalize } from "./statistics.ts";
import { upgrade, resolveSource, type Membership } from "./membership.ts";
import { readSheet } from "./sections.ts";
import { entry } from "./library.ts";
import { groupFor, isType, personalType } from "./packages/policy.ts";
import {
  uid,
  definition,
  descendants,
  walk,
  types,
  type Page,
  type Doc,
} from "./packages/registry.ts";
import type { Workspace } from "./storage.ts";

export const kinds = {
  text: "Text",
  number: "Number",
  check: "Checkbox",
  date: "Date",
  select: "Select",
  tags: "Multi-select",
  relation: "Relation",
};
export interface Field {
  id: string;
  name: string;
  kind: keyof typeof kinds;
  options: string[];
  counted?: boolean;
  fallback?: unknown;
  appliesTo?: string;
  reserved?: boolean;
  min?: number;
  max?: number;
  step?: number;
}
export interface Template {
  sheet?: import("./packages/sheets.ts").Sheet;
  notesId?: string;
  id: string;
  name: string;
  doc: Doc;
  fields: string[];
}
export interface Schema {
  fields: Field[];
  templates: Template[];
}
export interface Rule {
  key: string;
  op: string;
  value: string;
}
export interface SavedView {
  collection?: import("./packages/policy.ts").Group;
  id: string;
  name: string;
  layout: "table" | "gallery";
  scope: string;
  columns: string[];
  rules: Rule[];
  sort: string;
  desc: boolean;
}
export interface Database {
  defaultKind?: "link" | "instance";
  defaultType?: string;
  directOnly?: boolean;
  views: SavedView[];
  members?: string[];
  version?: 2;
  entries?: Membership[];
  localFields?: Field[];
  excluded?: string[];
  explicitOnly?: boolean;
}
export const builtins: Field[] = [
  { id: "title", name: "Name", kind: "text", options: [] },
  { id: "type", name: "Page type", kind: "select", options: [] },
  { id: "updated", name: "Last edited", kind: "date", options: [] },
  { id: "created", name: "Created", kind: "date", options: [] },
];
export function newView(name = "All pages", scope = "children"): SavedView {
  return {
    id: uid(),
    name,
    scope,
    layout: "table",
    columns: ["type", "updated"],
    rules: [],
    sort: "title",
    desc: false,
  };
}
export function install(t: Template) {
  types.set(t.id, {
    label: t.name,
    sheet: t.sheet,
    icon: "file-text",
    defaultView: "document",
    expected: [],
    suggested: [],
  });
}
export function fresh(doc: Doc) {
  const d = structuredClone(doc);
  const keys = new Map<string, string>();
  walk(d, (n) => {
    if (n.attrs?.id) {
      const id = uid();
      keys.set(n.attrs.id, id);
      n.attrs.id = id;
    }
  });
  walk(d, (n) => {
    if (n.type === "statistics")
      for (const s of n.attrs?.sources ?? [])
        if (s.block) s.block = keys.get(s.block) ?? s.block;
    if (n.attrs?.tableId)
      n.attrs.tableId = keys.get(n.attrs.tableId) ?? n.attrs.tableId;
  });
  return d;
}
export function value(p: Page, k: string): unknown {
  switch (k) {
    case "title":
      return p.title;
    case "type":
      return p.typeId;
    case "updated":
      return p.updatedAt;
    case "created":
      return p.createdAt;
    default:
      return p.properties[k];
  }
}
export function display(
  w: Workspace,
  p: Page,
  k: string,
  local?: Field[],
): string {
  const v = value(p, k);
  if (k === "type") return definition(p).label;
  if (k === "updated" || k === "created")
    return new Date(Number(v)).toLocaleDateString();
  if (Array.isArray(v))
    return v
      .map((a) =>
        (local?.find((f) => f.id === k) ?? w.field(k))?.kind === "relation"
          ? (w.pages.get(a)?.title ?? "Missing page")
          : a,
      )
      .join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v ?? "");
}
export function matches(w: Workspace, p: Page, rule: Rule, local?: Field[]) {
  let v = value(p, rule.key);
  const empty = v == null || v === "" || (Array.isArray(v) && !v.length);
  if (rule.op === "empty") return empty;
  if (rule.op === "filled") return !empty;
  if (empty) return false;
  if (rule.key === "created" || rule.key === "updated") {
    const date = new Date(Number(v));
    v = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  }
  const normalize = (x: unknown) => String(x).toLowerCase();
  const needle = normalize(rule.value);
  if (rule.op === "contains")
    return display(w, p, rule.key, local).toLowerCase().includes(needle);
  if (rule.op === "gt" || rule.op === "lt") {
    const a = typeof v === "number" ? v : String(v),
      b = typeof v === "number" ? Number(rule.value) : rule.value;
    return rule.op === "gt" ? a > b : a < b;
  }
  if (rule.key === "type" && (rule.op === "eq" || rule.op === "neq"))
    return isType(p.typeId, rule.value) !== (rule.op === "neq");
  const eq = Array.isArray(v)
    ? v.includes(rule.value)
    : normalize(v) === needle;
  return rule.op === "neq" ? !eq : eq;
}
export function rows(w: Workspace, db: Page, v: SavedView) {
  return queryRows(w, db, v).map((r) => r.page);
}
export function queryRows(w: Workspace, db: Page, v: SavedView) {
  const data = db.database!,
    entries = upgrade(data);
  const source = v.scope === "children" ? db.id : v.scope;
  const candidates =
    v.scope === "workspace"
      ? w.list
      : v.scope === "children" && db.database?.directOnly
        ? w.list.filter((p) => p.parentId === db.id)
        : descendants(w.list, source).filter((p) => p.id !== source);
  const children = v.scope === "children";
  const excluded = new Set(data.excluded);
  const selected = new Map<string, Membership[]>();
  for (const e of entries) {
    if (e.implicit) continue;
    const list = selected.get(e.source) ?? [];
    list.push(e);
    selected.set(e.source, list);
  }
  const implicit = new Map(
    entries.filter((e) => e.implicit).map((e) => [e.source, e]),
  );
  const members = children ? entries.filter((e) => !e.implicit) : [];
  if (!children || !data.explicitOnly)
    for (const p of candidates) {
      if (excluded.has(p.id) || p.boardOnly) continue;
      const explicit = selected.get(p.id);
      if (explicit) {
        if (!children) members.push(...explicit);
        continue;
      }
      members.push(
        implicit.get(p.id) ?? {
          id: "auto-" + p.id,
          source: p.id,
          implicit: true,
          values: {},
        },
      );
    }
  const visible = new Map(
    w.list
      .filter(
        (p) =>
          !p.boardOnly && (!w.referencePages || w.referencePages.has(p.id)),
      )
      .map((p) => [p.id, p]),
  );
  return members
    .filter((e) => e.source !== db.id)
    .map((e) => {
      const { library: ref, page: resolved } = resolveSource(
        e.source,
        visible,
        (id) => entry(w, id),
      );
      const original = e.instance ?? resolved;
      const preview = ref?.preview?.();
      const page: Page =
        original ??
        (preview
          ? { ...preview.page, id: e.source }
          : ref
            ? {
                ...db,
                id: e.source,
                title: ref.title,
                typeId: ref.typeId,
                properties: {},
                database: undefined,
              }
            : {
                ...db,
                id: e.source,
                typeId: "core.page",
                title: e.unresolved
                  ? "Link needed · " + e.unresolved
                  : "Unavailable page",
                properties: {},
                database: undefined,
              });
      const props = { ...page.properties };
      const requested = [
        ...v.columns,
        v.sort,
        ...v.rules.map((r) => r.key),
      ].filter((k) => k.startsWith("stat."));
      if (original && requested.length)
        for (const table of blocks(w.docs.get(page.id))) {
          for (const [row, c] of statistics(w, table, page).results) {
            const key = requested.find(
              (k) => normalize(k.slice(5)) === normalize(row.name),
            );
            if (key && !Object.hasOwn(props, key)) props[key] = c.value;
          }
        }
      if (
        (preview || original) &&
        [...v.columns, v.sort, ...v.rules.map((r) => r.key)].some((k) =>
          k.startsWith("calc."),
        )
      ) {
        const sheet = preview
          ? readSheet(preview.workspace, preview.page)
          : readSheet(w, page);
        for (const [id, x] of Object.entries(sheet.properties))
          props["calc." + id] = x;
      }
      for (const f of data.localFields ?? [])
        if (!f.appliesTo || isType(page.typeId, f.appliesTo))
          props[f.id] = e.values[f.id] ?? f.fallback;
      return {
        page,
        row: e,
        projected: { ...page, properties: props },
        ref,
        original,
      };
    })
    .filter(
      ({ projected: p }) =>
        (!v.collection || groupFor(p.typeId) === v.collection) &&
        v.rules.every((r) => matches(w, p, r, data.localFields)),
    )
    .sort(({ projected: p }, { projected: q }) => {
      const a = value(p, v.sort),
        b = value(q, v.sort);
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      const compare =
        typeof a === "number" && typeof b === "number"
          ? a - b
          : display(w, p, v.sort, data.localFields).localeCompare(
              display(w, q, v.sort, data.localFields),
              undefined,
              { numeric: true, sensitivity: "base" },
            );
      return (v.desc ? -compare : compare) || p.title.localeCompare(q.title);
    });
}
export interface Hit {
  page: Page;
  blockId?: string;
  label: string;
  context: string;
}
function prose(w: Workspace, n: Doc): string {
  if (n.type === "pageLink")
    return (
      w.pages.get(n.attrs?.objectId)?.title ??
      entry(w, n.attrs?.objectId)?.title ??
      "Missing page"
    );
  return n.text ?? n.content?.map((c) => prose(w, c)).join("") ?? "";
}
export function quantity(page: Page, field: Field, target: string) {
  return field.counted
    ? " × " + (page.quantities?.[field.id]?.[target] ?? 1)
    : "";
}
export function references(w: Workspace, p: Page) {
  const hits: (Hit & { target: string })[] = [];
  function add(
    target: string,
    label: string,
    context: string,
    blockId?: string,
  ) {
    if (target !== p.id)
      hits.push({ target, page: p, label, context, blockId });
  }
  function scan(n: Doc, parent?: Doc) {
    if (n.type === "pageLink")
      add(
        n.attrs?.objectId,
        "Mention",
        prose(w, parent ?? n),
        parent?.attrs?.id,
      );
    if (n.type === "inventory")
      for (const row of n.attrs?.rows ?? [])
        add(row.id, "Inventory", p.title + " × " + row.quantity, n.attrs?.id);
    if (n.type === "statistics")
      for (const s of n.attrs?.sources ?? [])
        add(s.page, "Statistics", p.title, n.attrs?.id);
    if (n.type === "databaseView")
      add(n.attrs?.objectId, "Database view", p.title, n.attrs?.id);
    if (n.type === "board") {
      const owner = w.list.find((page) => page.boardId === n.attrs?.boardId);
      if (owner) add(owner.id, "Board embed", owner.title, n.attrs?.id);
    }
    n.content?.forEach((c) => scan(c, n));
  }
  for (const e of memberships(p)) add(e.source, "Membership", p.title);
  scan(w.docs.get(p.id)!);
  for (const f of w.schema.fields)
    if (f.kind === "relation")
      for (const id of (p.properties[f.id] as string[]) ?? [])
        add(id, "Relation", f.name + quantity(p, f, id));
  if (p.boardId)
    for (const t of w.boards.get(p.boardId)?.tokens ?? [])
      if (t.target && !t.instance) add(t.target.objectId, "Token", t.name);
  return hits;
}
export function backlinks(w: Workspace, id: string) {
  return w.list.flatMap((p) => references(w, p)).filter((h) => h.target === id);
}
export function search(w: Workspace, query: string, scope = "") {
  const q = query.trim().toLowerCase();
  const find = searchIndex(q, w);
  const results: Hit[] = [];
  for (const p of scope ? descendants(w.list, scope) : w.list) {
    const hit = (label: string, context: string, blockId?: string) => {
      const i = find(context);
      if (i >= 0)
        results.push({
          page: p,
          label,
          context: context.slice(Math.max(0, i - 36), i + 100),
          blockId,
        });
    };
    hit(definition(p).label, p.title);
    if (!q) continue;
    for (const f of w.schema.fields)
      if (f.id in p.properties) hit(f.name, display(w, p, f.id));
    walk(w.docs.get(p.id)!, (n) => {
      if (
        ["heading", "paragraph", "codeBlock", "detailsSummary"].includes(
          n.type ?? "",
        )
      )
        hit("Text", prose(w, n), n.attrs?.id);
    });
  }
  return results.sort((a, b) => Number(!!a.blockId) - Number(!!b.blockId));
}
export function remapLinks(
  w: Workspace,
  p: Pick<Page, "properties" | "quantities" | "database" | "collections">,
  remap: (id: string) => string,
) {
  for (const f of w.schema.fields)
    if (f.kind === "relation" && Array.isArray(p.properties[f.id]))
      p.properties[f.id] = (p.properties[f.id] as string[]).map(remap);
  if (p.quantities)
    for (const [key, counts] of Object.entries(p.quantities))
      p.quantities[key] = Object.fromEntries(
        Object.entries(counts).map(([id, n]) => [remap(id), n]),
      );
  for (const db of databases(p)) {
    for (const e of upgrade(db)) {
      if (e.instance) {
        refreshRow(e);
        remapLinks(w, e.instance!, remap);
      } else if (!e.source.startsWith("pkg:")) e.source = remap(e.source);
      if (e.implicit) e.id = "auto-" + e.source;
      for (const f of db.localFields ?? [])
        if (f.kind === "relation" && Array.isArray(e.values[f.id]))
          e.values[f.id] = (e.values[f.id] as string[]).map(remap);
    }
    db.excluded = db.excluded?.map(remap);
    for (const v of db.views) {
      v.scope = remap(v.scope);
      for (const r of v.rules)
        if (
          (db.localFields?.find((f) => f.id === r.key) ?? w.field(r.key))
            ?.kind === "relation"
        )
          r.value = remap(r.value);
    }
  }
}

export function creationTypes(w: Workspace) {
  const replaced = new Set(
    [...types.values()]
      .filter((t) => w.enabled(t.packageId ?? ""))
      .map((t) => t.replaces),
  );
  return [...types].filter(
    ([id]) =>
      w.enabled(types.get(id)?.packageId ?? "") &&
      !types.get(id)?.legacy &&
      !types.get(id)?.packageOnly &&
      !replaced.has(id) &&
      (w.referee || (w.personalParent(w.activePC) && personalType(id))) &&
      id !== "core.campaign" &&
      (w.referee || !id.startsWith("custom.")) &&
      ((w.referee && w.tabletopEnabled) || id !== "table.scene"),
  );
}
export function viewType(view?: SavedView) {
  return (
    view?.rules.find((r) => r.key === "type" && r.op === "eq")?.value ??
    (view?.collection === "inventory"
      ? "core.item"
      : view?.collection === "spells"
        ? "five.spell"
        : undefined)
  );
}

// A filtered view can seed local checkboxes, never properties of a shared original.
export function entryDefaults(db: Database, view?: SavedView, type?: string) {
  return Object.fromEntries(
    (view?.rules ?? [])
      .filter(
        (rule) =>
          rule.op === "eq" &&
          db.localFields?.some(
            (f) =>
              f.id === rule.key &&
              f.kind === "check" &&
              (!f.appliesTo || (type && isType(type, f.appliesTo))),
          ),
      )
      .map((rule) => [rule.key, rule.value === "true"]),
  );
}

export function defaultType(w: Workspace, db?: Page, view?: SavedView) {
  const filter = viewType(view);
  const group = view?.collection;
  const choices = creationTypes(w);
  for (const id of [filter, db?.database?.defaultType]) {
    if (!id) continue;
    const preferred = choices.find(([, t]) => t.replaces === id)?.[0] ?? id;
    if (group && groupFor(preferred) !== group) continue;
    if (choices.some(([key]) => key === preferred)) return preferred;
  }
  return "core.page";
}
