import { isType } from "./packages/policy.ts";
import { entry } from "./library.ts";
import type { Workspace } from "./storage.ts";
import {
  memberships,
  snapshot,
  refreshRow,
  type Instance,
} from "./instances.ts";
import type { Database, Field } from "./catalog.ts";
import { uid, type Page, type Fields } from "./packages/registry.ts";

export interface Membership {
  instance?: Instance;
  id: string;
  source: string;
  values: Fields;
  implicit?: boolean;
  unresolved?: string;
}
export interface Calculation {
  value: number;
  contributions: { label: string; value: number; source?: string }[];
  warnings?: string[];
}
export function upgrade(db: Database) {
  if (db.members?.length || (db.version !== undefined && db.version !== 2))
    throw Error(
      "Unsupported database format. Export with the previous development build before upgrading.",
    );
  db.version = 2;
  db.localFields ??= [];
  delete db.members;
  return (db.entries ??= []);
}
export function link(
  db: Database,
  source: string,
  values: Fields = {},
  id: string = uid(),
) {
  const row: Membership = { id, source, values: structuredClone(values) };
  const entries = upgrade(db);
  // Linking a second copy should not hide values already set on an automatic row.
  const existing = entries.find((e) => e.source === source && e.implicit);
  if (existing) existing.implicit = false;
  entries.push(row);
  db.excluded = db.excluded?.filter((x) => x !== source);
  return row;
}
export function convert(w: Workspace, row: Membership) {
  if (row.instance || row.implicit) return false;
  const preview = entry(w, row.source)?.preview?.();
  const p = preview?.page ?? w.pages.get(row.source);
  if (
    !p ||
    isType(p.typeId, "core.rule") ||
    isType(p.typeId, "core.ability") ||
    p.boardOnly ||
    p.boardId ||
    p.typeId === "core.campaign" ||
    "doc" in p
  )
    return false;
  const doc = (preview?.workspace ?? w).docs.get(p.id);
  if (!doc) return false;
  row.instance = snapshot(p, doc, row.source);
  row.source = row.instance.id;
  return true;
}
export function addMember(
  w: Workspace,
  db: Database,
  source: string,
  values: Fields = {},
  kind = db.defaultKind ?? "link",
) {
  const row = link(db, source, values);
  if (kind === "instance") convert(w, row);
  return row;
}
export function moveEntry(from: Database, to: Database, row: Membership) {
  if (
    from === to ||
    !from.explicitOnly ||
    !to.explicitOnly ||
    !from.entries?.includes(row) ||
    row.implicit ||
    row.source.startsWith("restricted:") ||
    to.entries?.some((e) => e.id === row.id)
  )
    return false;
  const quantity = row.values["local.quantity"];
  removeEntry(from, row);
  row.values =
    typeof quantity === "number" &&
    to.localFields?.some(
      (f) => f.id === "local.quantity" && f.kind === "number",
    )
      ? { "local.quantity": quantity }
      : {};
  upgrade(to).push(row);
  return true;
}
export function duplicateEntry(db: Database, row: Membership) {
  const copy = structuredClone(row);
  refreshRow(copy);
  upgrade(db).push(copy);
  return copy;
}
export function setLocal(
  db: Database,
  row: Membership,
  field: Field,
  value: unknown,
) {
  if (!db.localFields?.some((f) => f.id === field.id))
    throw Error("Missing local column");
  const entries = upgrade(db);
  let target = entries.find((e) => e.id === row.id);
  if (!target) {
    if (!row.implicit) throw Error("Missing membership");
    target = row;
    entries.push(row);
  }
  target.values[field.id] = value;
}
export function removeEntry(db: Database, row: Membership) {
  db.entries = upgrade(db).filter((e) => e.id !== row.id);
  if (!db.explicitOnly && !db.entries.some((e) => e.source === row.source))
    (db.excluded ??= []).push(row.source);
}
export function dependsOn(p: Page | undefined, ids: ReadonlySet<string>) {
  return p && memberships(p).some((e) => ids.has(e.source));
}

// Page IDs and qualified library IDs occupy separate namespaces. Callers supply
// only the current campaign projection. Never resolve through a display name.
export function resolveSource<T>(
  source: string,
  pages: ReadonlyMap<string, Page>,
  library: (id: string) => T | undefined,
  allowed?: ReadonlySet<string>,
) {
  if (source.startsWith("pkg:")) return { library: library(source) };
  const page = pages.get(source);
  if (
    !page ||
    "doc" in page ||
    page.boardOnly ||
    (allowed && !allowed.has(source))
  )
    return {};
  return { page };
}
export function transfer(
  from: Database,
  to: Database,
  row: Membership,
  n: number,
) {
  const quantity = row.values["local.quantity"] ?? 1;
  if (
    from === to ||
    !from.explicitOnly ||
    !to.explicitOnly ||
    !from.entries?.includes(row) ||
    row.implicit ||
    row.unresolved ||
    row.source.startsWith("restricted:") ||
    typeof quantity !== "number" ||
    !Number.isSafeInteger(quantity) ||
    !Number.isSafeInteger(n) ||
    n < 1 ||
    n > quantity
  )
    return false;
  const values = { ...row.values, "local.quantity": n };
  for (const key of Object.keys(values)) {
    const f = from.localFields?.find((x) => x.id === key);
    if (!f || !to.localFields?.some((x) => x.id === key && x.kind === f.kind))
      return false;
  }
  for (const key of ["local.equipped", "local.attuned", "local.prepared"])
    if (key in values) Object.assign(values, { [key]: false });
  if (row.instance && n !== quantity) return false;
  const added = link(to, row.source, values);
  if (row.instance) added.instance = row.instance;
  if (n === quantity) removeEntry(from, row);
  else row.values["local.quantity"] = quantity - n;
  return true;
}
