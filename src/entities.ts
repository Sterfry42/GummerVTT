import {
  artwork,
  readSheet,
  writeSheet,
  setImage,
  portrait,
} from "./sections.ts";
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
    const data = readSheet(w, p);
    t.instance = {
      id: uid(),
      properties: structuredClone(data.properties),
      quantities: structuredClone(data.quantities),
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
    art: artwork(w, page),
    size: style?.size ?? 1,
    color: style?.color ?? "#85efcd",
  });
  token.name = name;
  bind(w, token, page);
  return token;
}
// A hosted board snapshot replaces token objects. A sheet may follow an
// updated placement only if both the instance and its definition still match.
export function sheetInstance(board: Board, page: Page, token: Token) {
  const current = board.find(token.id);
  if (
    current?.instance &&
    current.instance.id === token.instance?.id &&
    current.target?.objectId === page.id
  )
    return current;
}
export function sheetData(w: Workspace, p: Page, t?: Token): Page {
  if (!t?.instance) return readSheet(w, p);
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
  setImage(w, p, "Portrait", source ? portrait(w, source) : t.art);
  if (source) setImage(w, p, "Token", portrait(w, source, "Token"));
  p.tokenStyle = { size: t.size, color: t.color };
  const data = readSheet(w, p);
  if (t.instance) {
    data.properties = {
      ...data.properties,
      ...structuredClone(t.instance.properties),
    };
    data.quantities = structuredClone(t.instance.quantities);
  }
  if (t.properties?.status && !data.properties["standard.conditions"])
    data.properties["standard.conditions"] = t.properties.status;
  writeSheet(w, p, data);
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
    const equipped = p.properties["standard.equipped"];
    if (Array.isArray(equipped))
      p.properties["standard.equipped"] = equipped.filter((key) => key !== id);
    delete counts[id];
  }
  p.properties[key] = [...items];
}
