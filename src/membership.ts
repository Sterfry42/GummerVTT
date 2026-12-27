import type { Database, Field } from "./catalog.ts";
import { uid, type Page, type Fields } from "./packages/registry.ts";

export interface Membership {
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
  const entries = (db.entries ??= []);
  db.localFields ??= [];
  for (const [i, source] of db.members.entries()) {
    if (!entries.some((e) => e.source === source))
      entries.push({ id: "legacy-" + i, source, values: {} });
  }
  if (db.members.length) db.members = [];
  db.version = 2;
  return entries;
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
  if (!db.entries.some((e) => e.source === row.source))
    (db.excluded ??= []).push(row.source);
}
export function dependsOn(p: Page | undefined, ids: ReadonlySet<string>) {
  return p?.database?.entries?.some((e) => ids.has(e.source));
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
  if (!page || page.boardOnly || (allowed && !allowed.has(source))) return {};
  return { page };
}
