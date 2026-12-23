import { type Page, types, uid } from "./packages/registry.ts";
import type { Sheet } from "./packages/sheets.ts";
import type { Workspace } from "./storage.ts";
import type { Board, Token, Point } from "./model.ts";

export function sheetFor(w: Workspace, id: string): Sheet | undefined {
  const configured = types.get(id)?.sheet;
  if (configured) return configured;
  const template = w.schema.templates.find((t) => t.id === id);
  if (template)
    return {
      group: template.name,
      fields: template.fields.flatMap((key) => w.field(key) ?? []),
    };
}
export function campaign(w: Workspace, p: Page) {
  let node: Page | undefined = p;
  while (node && node.typeId !== "core.campaign")
    node = w.pages.get(node.parentId ?? "");
  return node?.id ?? null;
}
export function bind(w: Workspace, t: Token, p?: Page) {
  delete t.instance;
  t.target = p ? { objectId: p.id } : undefined;
  if (p && sheetFor(w, p.typeId)?.reusable) {
    t.instance = {
      id: uid(),
      properties: structuredClone(p.properties),
      quantities: structuredClone(p.quantities),
    };
  }
}
export function place(w: Workspace, board: Board, page: Page, point: Point) {
  const sheet = sheetFor(w, page.typeId);
  if (!sheet?.placeable) throw Error("This type cannot be placed");
  const style = page.tokenStyle;
  let name = page.title;
  if (sheet.reusable) {
    let i = 1;
    do {
      name = page.title.slice(0, 50) + " #" + i++;
    } while (board.data.tokens.some((t) => t.name === name));
  }
  const token = board.add(point, {
    ...point,
    id: "",
    name,
    art: style?.art || page.cover || "",
    size: style?.size ?? 1,
    color: style?.color ?? "#85efcd",
  });
  token.name = name;
  bind(w, token, page);
  return token;
}
export function sheetData(p: Page, t?: Token): Page {
  if (!t?.instance) return p;
  return {
    ...p,
    title: t.name,
    properties: t.instance.properties,
    quantities: t.instance.quantities,
  };
}
export function saveInstance(t: Token, p: Page) {
  if (!t.instance) throw Error("Missing instance");
  t.name = p.title;
  t.instance.properties = p.properties;
  t.instance.quantities = p.quantities;
}
export function promote(
  w: Workspace,
  scene: Page,
  t: Token,
  title: string,
  type = "core.npc",
) {
  const source = w.pages.get(t.target?.objectId ?? "");
  const p = w.create(type, title, campaign(w, scene));
  p.cover = source?.cover || t.art;
  p.tokenStyle = { art: t.art, size: t.size, color: t.color };
  if (t.instance) {
    Object.assign(p.properties, structuredClone(t.instance.properties));
    p.quantities = structuredClone(t.instance.quantities);
  }
  if (t.properties?.status && !p.properties["standard.conditions"])
    p.properties["standard.conditions"] = t.properties.status;
  t.name = title;
  bind(w, t, p);
  return p;
}
export function adjustItem(p: Page, key: string, id: string, delta: number) {
  const items = new Set<string>(
    Array.isArray(p.properties[key]) ? (p.properties[key] as string[]) : [],
  );
  const counts = ((p.quantities ??= {})[key] ??= {});
  const n = (items.has(id) ? (counts[id] ?? 1) : 0) + delta;
  if (n > 0) {
    items.add(id);
    counts[id] = n;
  } else {
    items.delete(id);
    delete counts[id];
  }
  p.properties[key] = [...items];
}
