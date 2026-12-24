import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import { isType } from "./packages/policy.ts";
export type Entry = {
  id: string;
  title: string;
  group: string;
  typeId: string;
  packageId: string;
  open: (workspace: Workspace, show: (page: Page) => void) => void;
};
export const collections = new Map<
  string,
  {
    packageId: string;
    title: string;
    groups: { title: string; count: number; open: Entry["open"] }[];
  }
>();
const index = new Map<string, Entry>();
export function registerEntries(entries: Entry[]) {
  for (const entry of entries) index.set(entry.id, entry);
}
export function entry(w: Workspace, id: string) {
  const e = index.get(id);
  return e && w.enabled(e.packageId) ? e : undefined;
}
export function lookup(w: Workspace, term: string, base = "", limit = 30) {
  const q = term.trim().toLowerCase();
  if (!q && !base) return [];
  const rank = (e: Entry) =>
    e.title.toLowerCase() === q
      ? 0
      : e.title.toLowerCase().startsWith(q)
        ? 1
        : 2;
  return [...index.values()]
    .filter(
      (e) =>
        w.enabled(e.packageId) &&
        (!base || isType(e.typeId, base)) &&
        (e.title + " " + e.group + " " + e.typeId).toLowerCase().includes(q),
    )
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
    .slice(0, limit);
}
