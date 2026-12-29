import { blocks, statistics } from "./statistics.ts";
import { uid, type Page, type Doc, definition } from "./packages/registry.ts";
import type { Workspace, Layout } from "./storage.ts";
import { section, words, readSheet } from "./sections.ts";
import { sheetFor } from "./entities.ts";
import { entry } from "./library.ts";

export type Source = { page: string; blockId?: string; heading?: string };
export type Card = Source & {
  id: string;
  width: number;
  height: number;
  folded?: boolean;
  fields?: string[];
};
export type Detail = { id: string; label: string; value: string };
export function same(a: Source, b: Source) {
  return (
    a.page === b.page &&
    (a.blockId || b.blockId ? a.blockId === b.blockId : a.heading === b.heading)
  );
}
export function insert(
  cards: Card[],
  source: Source,
  index = cards.length,
  copy?: Card,
) {
  const found = !copy && cards.find((c) => same(c, source));
  if (found) return found;
  const card: Card = {
    page: source.page,
    blockId: source.blockId,
    heading: source.blockId ? undefined : source.heading,
    id: uid(),
    width: copy?.width ?? 1,
    height: copy?.height ?? 2,
    folded: copy?.folded,
    fields: copy?.fields?.slice(),
  };
  cards.splice(index, 0, card);
  return card;
}
export function remove(cards: Card[], card: Card) {
  const i = cards.indexOf(card);
  if (i >= 0) cards.splice(i, 1);
}
export function move(cards: Card[], card: Card, index: number) {
  const old = cards.indexOf(card);
  if (old < 0) return;
  cards.splice(old, 1);
  cards.splice(Math.max(0, index), 0, card);
}
export function collection(
  layout: Layout,
  user: string,
  scope: string | undefined,
) {
  return ((layout.notecards ??= {})[JSON.stringify([user, scope])] ??= []);
}
export function migrate(w: Workspace) {
  const l = w.layout,
    cards = collection(l, w.user, w.scope),
    prefix = (w.scope ?? "local") + ":";
  if (!l.pins?.length) return cards;
  const ids = new Set(w.list.map((p) => p.id));
  l.pins = l.pins.filter((pin) => {
    if (!w.remote && !ids.has(pin.page) && w.pages.has(pin.page)) return true;
    const key = "pin:" + JSON.stringify([pin.page, pin.heading]);
    const placement = l.panels?.[prefix + key] ?? l.panels?.[key];
    const ref = upgrade(w, pin);
    if (!cards.some((c) => same(c, ref)))
      insert(cards, ref).folded = placement?.collapsed ?? pin.folded;
    if (l.panels) {
      delete l.panels[prefix + key];
      delete l.panels[key];
    }
    return false;
  });
  return cards;
}
export function visible(w: Workspace, p?: Page): p is Page {
  return (
    !!p &&
    !p.boardOnly &&
    (!w.referencePages || w.referencePages.has(p.id) || !!w.owner?.(p.id))
  );
}
export function upgrade(w: Workspace, s: Source): Source {
  if (s.blockId || !s.heading || !visible(w, w.pages.get(s.page))) return s;
  const id = section(w.docs.get(s.page) ?? {}, s.heading)?.heading.attrs?.id;
  return id ? { page: s.page, blockId: id } : s;
}
export function lines(n: Doc): string {
  if (n.text) return n.text;
  if (n.type === "hardBreak") return "\n";
  const children = n.content?.map(lines) ?? [];
  switch (n.type) {
    case "tableRow":
      return children.join(" · ");
    case "taskItem":
      return (n.attrs?.checked ? "☑ " : "☐ ") + children.join(" ");
    case "bulletList":
    case "orderedList":
    case "taskList":
    case "table":
    case "blockquote":
      return children.join("\n");
    default:
      return children.join("");
  }
}
export function resolveSource(w: Workspace, s: Source) {
  const library = entry(w, s.page);
  if (library) {
    let data: ReturnType<NonNullable<typeof library.preview>> | undefined;
    try {
      data = library.preview?.();
    } catch {
      return;
    }
    return {
      title: library.title,
      subtitle: library.group,
      library,
      page: data?.page,
      workspace: data?.workspace ?? w,
      text: "",
      blockId: undefined,
      available: data?.available,
      extra: data?.extra,
    };
  }
  const p = w.pages.get(s.page);
  if (!visible(w, p)) return;
  const root = w.owner?.(p.id)?.root ?? p;
  if (
    !w.list.includes(root) ||
    (w.referencePages && !w.referencePages.has(root.id))
  )
    return;
  const doc = w.docs.get(p.id);
  if (!doc) return;
  let nodes = doc.content ?? [],
    title = p.title,
    subtitle = sheetFor(w, p.typeId)?.group ?? definition(p).label,
    blockId: string | undefined;
  if (s.blockId || s.heading) {
    const i = s.blockId
      ? nodes.findIndex(
          (n) => n.type === "heading" && n.attrs?.id === s.blockId,
        )
      : 0;
    if (i < 0) return;
    const part = section(
      { content: nodes.slice(i) },
      s.blockId ? words(nodes[i]) : s.heading!,
    );
    if (!part) return;
    title = words(part.heading) || "Untitled section";
    subtitle = p.title;
    nodes = part.body;
    blockId = part.heading.attrs?.id;
  }
  return {
    title,
    subtitle,
    page: p,
    workspace: w,
    text: nodes.map(lines).filter(Boolean).join("\n"),
    blockId,
    library: undefined,
    available: undefined,
    extra: undefined,
  };
}
export type Resolved = NonNullable<ReturnType<typeof resolveSource>>;
export function preview(r: Resolved, s: Source) {
  const fields: Detail[] = [];
  const add = (id: string, label: string, v: unknown) => {
    if (
      ["number", "string", "boolean"].includes(typeof v) &&
      String(v).trim() &&
      !(typeof v === "number" && !Number.isFinite(v))
    )
      fields.push({ id, label, value: String(v) });
  };
  const p = r.page,
    spec = p && sheetFor(r.workspace, p.typeId);
  if (p && spec && !s.blockId && !s.heading) {
    const data = readSheet(r.workspace, p);
    let custom: ReturnType<NonNullable<typeof spec.notecard>> = {};
    try {
      custom = spec.notecard?.(data) ?? {};
    } catch {
      // A presentation hook must not interrupt page writes.
      if (r.text) add("excerpt", "Excerpt", r.text);
      return fields;
    }
    const order = custom.order ?? [
      ...(spec.health ?? []),
      "standard.ac",
      "standard.description",
    ];
    const byId = new Map(spec.fields.map((f) => [f.id, f]));
    for (const id of new Set([...order, ...byId.keys()])) {
      const f = byId.get(id);
      if (r.available && !r.available.has(id)) continue;
      if (f && f.kind !== "relation")
        add(id, f.name, custom.values?.[id] ?? data.properties[id]);
    }
    if (spec.reusable)
      fields.forEach((f) => {
        if (spec.health?.includes(f.id)) f.label = "Base " + f.label;
      });
    fields.push(...(custom.extra ?? []));
    if (r.extra) fields.splice(Math.min(5, fields.length), 0, ...r.extra);
  }
  if (p && !s.heading)
    for (const t of blocks(r.workspace.docs.get(p.id)))
      if (!s.blockId || s.blockId === t.id)
        for (const [row, c] of statistics(r.workspace, t, p).results)
          if (row.name.trim())
            add("stat." + t.id + "." + row.id, row.name, c.value);
  if (r.text && !fields.length) add("excerpt", "Excerpt", r.text);
  return fields;
}
export function selected(fields: Detail[], card: Card) {
  return card.fields
    ? card.fields.flatMap((id) => fields.find((f) => f.id === id) ?? [])
    : fields.slice(0, 7);
}
