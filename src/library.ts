import { searchIndex } from "./searchTerms.ts";
import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import { isType } from "./packages/policy.ts";
export type LibraryDatabase = {
  source: Workspace;
  db: Page;
  entries: Map<string, Entry>;
};
export type Entry = {
  category?: string;
  selectable?: boolean;
  source?: string;
  id: string;
  title: string;
  group: string;
  typeId: string;
  packageId: string;
  preview?: () => {
    workspace: Workspace;
    page: Page;
    available?: Set<string>;
    extra?: import("./notecards.ts").Detail[];
  };
  give?: (w: Workspace, pc: Page) => boolean;
  copy?: (w: Workspace) => Page;
  open: (workspace: Workspace, show: (page: Page) => void) => void;
};
export const collections = new Map<
  string,
  {
    packageId: string;
    title: string;
    groups: {
      title: string;
      count: number;
      load?: () => LibraryDatabase;
      open: Entry["open"];
    }[];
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
export function lookup(
  w: Workspace,
  term: string,
  base = "",
  limit = 30,
  group?: { packageId: string; group: string },
) {
  const q = term.trim().toLowerCase();
  if (!q && !base && !group) return [];
  const find = searchIndex(q, w);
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
        (!group ||
          (group.packageId === e.packageId && group.group === e.group)) &&
        (!base || isType(e.typeId, base)) &&
        find(e.title + " " + e.group + " " + e.typeId) >= 0,
    )
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
    .slice(0, limit);
}
