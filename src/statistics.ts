import { definition } from "./packages/registry.ts";
import { readSheet } from "./sections.ts";
import { groupFor, type Group } from "./packages/policy.ts";
import type { Doc, Page } from "./packages/registry.ts";
import type { Calculation, Membership } from "./membership.ts";
import type { Workspace } from "./storage.ts";

export type StatRow = {
  id: string;
  name: string;
  base: number;
  metric?: string;
  operation?: "sum" | "count" | "min" | "max" | "average";
};
export type StatSource = {
  page: string;
  collection?: Group;
  block?: string;
  condition?: string;
  quantity?: boolean;
};
export type Stats = {
  id: string;
  rows: StatRow[];
  sources: StatSource[];
  hideBase?: boolean;
};
export const normalize = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();
export function blocks(doc?: Doc): Stats[] {
  const out: Stats[] = [];
  function visit(n: Doc) {
    if (
      n.type === "statistics" &&
      Array.isArray(n.attrs?.rows) &&
      Array.isArray(n.attrs.sources)
    )
      out.push(n.attrs as Stats);
    n.content?.forEach(visit);
  }
  if (doc) visit(doc);
  return out;
}
type Context = Workspace;
export function statistics(w: Context, table: Stats, owner?: Page) {
  const pages = new Map(
    w.list
      .filter(
        (p) =>
          !p.boardOnly && (!w.referencePages || w.referencePages.has(p.id)),
      )
      .map((p) => [p.id, p]),
  );
  if (owner) pages.set(owner.id, owner);
  const names = new Set<string>(),
    warnings = new Set<string>();
  const cache = new Map<Stats, Map<StatRow, Calculation>>();
  const rootKey = owner?.id;
  const active = new Set<Stats>();
  let budget = 10000;
  function compute(t: Stats, origin?: Page): Map<StatRow, Calculation> {
    const prior = cache.get(t);
    if (prior) return prior;
    const result = new Map<StatRow, Calculation>();
    if (active.has(t) || active.size >= 48) {
      warnings.add("Circular or too deeply nested statistics");
      return result;
    }
    active.add(t);
    const seen = new Set<string>();
    const inputs = new Map<string, Calculation["contributions"]>();
    function collect(
      p: Page | undefined,
      s: StatSource,
      key: string,
      amount = 1,
    ) {
      if (!p) {
        warnings.add("Source unavailable");
        return;
      }
      const tables = blocks(w.docs.get(p.id)).filter(
        (b) => !s.block || b.id === s.block,
      );
      if (s.block && !tables.length)
        warnings.add("Statistics block unavailable");
      for (const b of tables) {
        if (p.id === rootKey && b.id === table.id) {
          warnings.add("Circular statistics");
          continue;
        }
        const id = JSON.stringify([key, b.id]);
        if (seen.has(id)) continue;
        seen.add(id);
        for (const [row, c] of compute(b, p)) {
          if (!row.name.trim()) continue;
          if (t === table) names.add(row.name);
          const name = normalize(row.name),
            list = inputs.get(name) ?? [];
          const value = c.value * amount;
          if (Number.isFinite(value))
            list.push({
              label: p.title + (amount === 1 ? "" : " × " + amount),
              value,
              source: p.id,
            });
          else warnings.add("Invalid contribution");
          inputs.set(name, list);
        }
      }
    }
    for (const s of t.sources) {
      if (--budget < 0) {
        warnings.add("Too many sources");
        break;
      }
      const p = pages.get(s.page);
      if (!p?.database || s.block) {
        collect(p, s, s.page);
        continue;
      }
      const db = p.database;
      const rows: Membership[] = db.entries?.filter((e) => !e.implicit) ?? [];
      if (!db.explicitOnly)
        for (const child of pages.values())
          if (
            child.parentId === p.id &&
            !db.excluded?.includes(child.id) &&
            !rows.some((e) => e.source === child.id)
          )
            rows.push(
              db.entries?.find((e) => e.implicit && e.source === child.id) ?? {
                id: "auto-" + child.id,
                source: child.id,
                values: {},
              },
            );
      for (const r of rows) {
        if (--budget < 0) {
          warnings.add("Too many entries");
          break;
        }
        if (s.condition) {
          const f = db.localFields?.find(
            (f) => f.id === s.condition && f.kind === "check",
          );
          if (!f) {
            warnings.add("Condition unavailable");
            continue;
          }
          if ((r.values[s.condition] ?? f.fallback) !== true) continue;
        }
        if (r.source.startsWith("pkg:")) continue;
        const source = r.instance ?? pages.get(r.source);
        const type = source?.typeId;
        if (s.collection && type && groupFor(type) !== s.collection) continue;
        const amount = s.quantity ? (r.values["local.quantity"] ?? 1) : 1;
        if (
          typeof amount === "number" &&
          Number.isFinite(amount) &&
          amount >= 0
        )
          collect(source, s, JSON.stringify([p.id, r.id]), amount);
        else warnings.add("Invalid quantity");
      }
    }
    const metrics =
      origin && t.rows.some((r) => r.metric)
        ? definition(origin).composition?.calculations(readSheet(w, origin))
        : undefined;
    for (const row of t.rows) {
      if (row.metric) {
        const c =
          metrics && Object.hasOwn(metrics, row.metric)
            ? metrics[row.metric]
            : undefined;
        if (c) result.set(row, c);
        else warnings.add("Package statistic unavailable");
        continue;
      }
      if (typeof row.name !== "string" || !Number.isFinite(row.base)) {
        warnings.add("Invalid statistic");
        continue;
      }
      const parts = inputs.get(normalize(row.name)) ?? [],
        values = parts.map((x) => x.value);
      const sum = values.reduce((a, b) => a + b, 0);
      const adjustment = !values.length
        ? 0
        : row.operation === "count"
          ? values.length
          : row.operation === "max"
            ? Math.max(...values)
            : row.operation === "min"
              ? Math.min(...values)
              : row.operation === "average"
                ? sum / values.length
                : sum;
      const value = row.base + adjustment;
      if (!Number.isFinite(value)) {
        warnings.add("Total out of range");
        continue;
      }
      result.set(row, {
        value,
        contributions: [{ label: "Base", value: row.base }, ...parts],
      });
    }
    active.delete(t);
    cache.set(t, result);
    return result;
  }
  const results = compute(table, owner);
  return { results, names: [...names], warnings: [...warnings] };
}

export function statisticsDependOn(
  w: Workspace,
  page: string,
  ids: ReadonlySet<string>,
) {
  const visited = new Set<string>();
  function check(key: string): boolean {
    if (ids.has(key)) return true;
    if (visited.has(key)) return false;
    visited.add(key);
    for (const t of blocks(w.docs.get(key)))
      for (const s of t.sources) {
        if (check(s.page)) return true;
        const db = w.pages.get(s.page)?.database;
        if (db?.entries?.some((e) => check(e.source))) return true;
        if (db && !db.explicitOnly) return true;
      }
    return false;
  }
  return check(page);
}
