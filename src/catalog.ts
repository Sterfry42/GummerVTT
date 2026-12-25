import { entry } from "./library.ts";
import { isType, personalType } from "./packages/policy.ts";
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
  defaultType?: string;
  directOnly?: boolean;
  views: SavedView[];
  members: string[];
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
export function display(w: Workspace, p: Page, k: string): string {
  const v = value(p, k);
  if (k === "type") return definition(p).label;
  if (k === "updated" || k === "created")
    return new Date(Number(v)).toLocaleDateString();
  if (Array.isArray(v))
    return v
      .map((a) =>
        w.field(k)?.kind === "relation"
          ? (w.pages.get(a)?.title ?? "Missing page")
          : a,
      )
      .join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v ?? "");
}
export function matches(w: Workspace, p: Page, rule: Rule) {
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
    return display(w, p, rule.key).toLowerCase().includes(needle);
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
  const source = v.scope === "children" ? db.id : v.scope;
  const included = new Set(db.database?.members);
  const candidates =
    v.scope === "workspace"
      ? w.list
      : v.scope === "children" && db.database?.directOnly
        ? w.list.filter((p) => p.parentId === db.id)
        : descendants(w.list, source).filter((p) => p.id !== source);
  if (v.scope === "children") for (const p of candidates) included.add(p.id);
  const pages =
    v.scope === "children"
      ? w.list.filter((p) => included.has(p.id))
      : candidates;
  return pages
    .filter((p) => p.id !== db.id && v.rules.every((r) => matches(w, p, r)))
    .sort((p, q) => {
      const a = value(p, v.sort),
        b = value(q, v.sort);
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      const compare =
        typeof a === "number" && typeof b === "number"
          ? a - b
          : display(w, p, v.sort).localeCompare(
              display(w, q, v.sort),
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
    if (n.type === "databaseView")
      add(n.attrs?.objectId, "Database view", p.title, n.attrs?.id);
    if (n.type === "board") {
      const owner = w.list.find((page) => page.boardId === n.attrs?.boardId);
      if (owner) add(owner.id, "Board embed", owner.title, n.attrs?.id);
    }
    n.content?.forEach((c) => scan(c, n));
  }
  scan(w.docs.get(p.id)!);
  for (const f of w.schema.fields)
    if (f.kind === "relation")
      for (const id of (p.properties[f.id] as string[]) ?? [])
        add(id, "Relation", f.name + quantity(p, f, id));
  if (p.boardId)
    for (const t of w.boards.get(p.boardId)?.tokens ?? [])
      if (t.target) add(t.target.objectId, "Token", t.name);
  return hits;
}
export function backlinks(w: Workspace, id: string) {
  return w.list.flatMap((p) => references(w, p)).filter((h) => h.target === id);
}
export function search(w: Workspace, query: string, scope = "") {
  const q = query.trim().toLowerCase();
  const results: Hit[] = [];
  for (const p of scope ? descendants(w.list, scope) : w.list) {
    const hit = (label: string, context: string, blockId?: string) => {
      const i = context.toLowerCase().indexOf(q);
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
  p: Pick<Page, "properties" | "quantities" | "database">,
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
  if (p.database) {
    p.database.members = p.database.members.map(remap);
    for (const v of p.database.views) {
      v.scope = remap(v.scope);
      for (const r of v.rules)
        if (w.field(r.key)?.kind === "relation") r.value = remap(r.value);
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
      !replaced.has(id) &&
      (w.referee || (w.personalParent(w.activePC) && personalType(id))) &&
      id !== "core.campaign" &&
      (w.referee || !id.startsWith("custom.")) &&
      ((w.referee && w.tabletopEnabled) || id !== "table.scene"),
  );
}
export function defaultType(w: Workspace, db?: Page, view?: SavedView) {
  const preferred =
    db?.database?.defaultType ??
    view?.rules.find((r) => r.key === "type" && r.op === "eq")?.value;
  const replacement =
    preferred &&
    creationTypes(w).find(([, t]) => t.replaces === preferred)?.[0];
  if (replacement) return replacement;
  return preferred && creationTypes(w).some(([id]) => id === preferred)
    ? preferred
    : "core.page";
}
