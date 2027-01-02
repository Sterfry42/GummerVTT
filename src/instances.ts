import type { Page, Doc } from "./packages/registry.ts";
import type { Membership } from "./membership.ts";
import type { Token, BoardData } from "./model.ts";

type Owner = Pick<Page, "database" | "collections">;
export function databases(p: Owner) {
  const extra = Object.values(p.collections ?? {});
  return p.database ? [p.database, ...extra] : extra;
}
export function memberships(p: Owner) {
  if (!p.collections) return p.database?.entries ?? [];
  return databases(p).flatMap((db) => db.entries ?? []);
}

export type Instance = Page & { doc: Doc; origin?: string };

export function embedded(p?: Page | Token["instance"]): Instance | undefined {
  return p && "doc" in p ? (p as Instance) : undefined;
}

// Only structural bindings follow a copy. Ordinary references retain their destinations.
export function snapshot(
  p: Page,
  doc: Doc,
  origin = p.id,
  id: string = crypto.randomUUID(),
): Instance {
  const copy: Instance = structuredClone({
    ...p,
    doc,
    id,
    origin: embedded(p)?.origin ?? origin,
    parentId: null,
  });
  delete copy.boardId;
  delete copy.boardOnly;
  Reflect.deleteProperty(copy, "right");
  function visit(n: Doc) {
    if (n.type === "databaseView" && n.attrs?.objectId === p.id)
      n.attrs.objectId = id;
    if (n.type === "statistics")
      for (const s of n.attrs?.sources ?? []) if (s.page === p.id) s.page = id;
    n.content?.forEach(visit);
  }
  visit(copy.doc);
  for (const row of memberships(copy)) refreshRow(row);
  return copy;
}
export function refreshRow(row: Membership) {
  row.id = crypto.randomUUID();
  if (row.instance) {
    row.instance = snapshot(row.instance, row.instance.doc);
    row.source = row.instance.id;
  }
}
export function* owned(p: Page): Generator<Instance> {
  for (const row of memberships(p))
    if (row.instance) {
      yield row.instance;
      yield* owned(row.instance);
    }
}
export function locate(
  pages: Iterable<Page>,
  boards: Map<string, BoardData>,
  id: string,
) {
  for (const root of pages) {
    for (const instance of owned(root))
      if (instance.id === id) return { root, instance };
    const board = root.boardId && boards.get(root.boardId);
    if (board)
      for (const token of board.tokens) {
        const page = embedded(token.instance);
        if (!page) continue;
        if (page.id === id) return { root, instance: page, board, token };
        for (const instance of owned(page))
          if (instance.id === id) return { root, instance, board, token };
      }
  }
}
// Enumeration stays registered-only. Exact handles resolve within the loaded projection.
export class DocumentMap<T extends Page | Doc> extends Map<string, T> {
  lookup!: (key: string) => T | undefined;
  update?: (key: string, value: T) => boolean;
  registered(key: string) {
    return super.has(key);
  }
  override get(key: string) {
    return super.get(key) ?? this.lookup(key);
  }
  override has(key: string) {
    return super.has(key) || !!this.lookup(key);
  }
  register(key: string, value: T) {
    return super.set(key, value);
  }
  override set(key: string, value: T) {
    if (!super.has(key) && this.update?.(key, value)) return this;
    return super.set(key, value);
  }
}
