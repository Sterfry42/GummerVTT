import {
  grantsView,
  supportsAbilities,
  grantCollection,
  diceText,
  parseDice,
} from "./packages/abilities.ts";
import type { Activity } from "./packages/fiveActions.ts";
import { embedded } from "./instances.ts";
import type { Sheet } from "./packages/sheets.ts";
import {
  uid,
  block,
  definition,
  type Doc,
  type Page,
} from "./packages/registry.ts";
import type { Workspace } from "./storage.ts";

export const words = (node: Doc): string =>
  node.text ??
  (node.type === "hardBreak"
    ? "\n"
    : (node.content?.map(words).join("") ?? ""));
const label = (s: string) => s.trim().toLowerCase();
type Section = { heading: Doc; body: Doc[]; direct: Doc[] };
// Headings and their ranges are always resolved from visible text, never cached IDs.
export function section(doc: Doc, ...path: string[]): Section | undefined {
  let nodes = doc.content ?? [];
  let result: Section | undefined;
  for (const title of path) {
    const start = nodes.findIndex(
      (n) => n.type === "heading" && label(words(n)) === label(title),
    );
    if (start < 0) return;
    const heading = nodes[start],
      level = heading.attrs?.level ?? 1;
    let end = start + 1;
    while (
      end < nodes.length &&
      !(nodes[end].type === "heading" && nodes[end].attrs?.level <= level)
    )
      end++;
    const body = nodes.slice(start + 1, end);
    const nested = body.findIndex((n) => n.type === "heading");
    result = {
      heading,
      body,
      direct: nested < 0 ? body : body.slice(0, nested),
    };
    nodes = body;
  }
  return result;
}
export function table(doc: Doc, heading: string) {
  const s = section(doc, heading),
    id = s?.heading.attrs?.tableId;
  return s?.direct.find(
    (n) => n.type === "table" && (!id || id === n.attrs?.id),
  );
}
export function cell(doc: Doc, heading: string, row: string) {
  return table(doc, heading)?.content?.find(
    (r) => r.content?.[0] && label(words(r.content[0])) === label(row),
  )?.content?.[1]?.content?.[0];
}
export function query(doc: Doc, path: string, spec?: Sheet) {
  const parts = path.split(".");
  if (parts[0] === "character") parts.shift();
  const heading = parts.shift()!;
  const s = section(doc, heading);
  if (!s) return;
  if (!parts.length) return s.body;
  const key = parts.join(".");
  if (key === "table") return table(doc, heading);
  if (key === "database")
    return s.direct.find(
      (n) => n.type === "databaseView" || n.type === "inventory",
    );
  if (key === "image") return s.direct.find((n) => n.type === "image");
  const nested = section(doc, heading, ...parts);
  if (nested) return nested.body;
  const field = spec?.fields.find(
    (f) =>
      f.section &&
      label(f.section) === label(heading) &&
      f.id.split(".").at(-1) === key,
  );
  const value = cell(doc, heading, field?.name ?? key);
  if (value) {
    const raw = words(value);
    return field?.kind === "number"
      ? raw.trim() && Number.isFinite(Number(raw))
        ? Number(raw)
        : undefined
      : raw;
  }
}
export type Entry = { id: string; quantity: number; equipped: boolean };
export function inventory(doc: Doc) {
  return section(doc, "Inventory")?.direct.find((n) => n.type === "inventory");
}
export function portrait(w: Workspace, p: Page, title = "Portrait"): string {
  return (
    section(embedded(p)?.doc ?? w.docs.get(p.id)!, title)?.direct.find(
      (n) => n.type === "image",
    )?.attrs?.src ?? ""
  );
}
export function artwork(w: Workspace, p: Page) {
  return portrait(w, p, "Token") || portrait(w, p);
}
export function setImage(w: Workspace, p: Page, title: string, src: string) {
  const doc = embedded(p)?.doc ?? w.docs.get(p.id)!,
    s = section(doc, title);
  const img = s?.direct.find((n) => n.type === "image");
  if (img) {
    img.attrs!.src = src;
    return;
  }
  if (!s) doc.content!.push(heading(title));
  const pos = s ? doc.content!.indexOf(s.heading) + 1 : doc.content!.length;
  doc.content!.splice(pos, 0, block("image", "", { src, alt: title }));
}
const heading = (name: string) => block("heading", name, { level: 2 });
function setText(node: Doc, value: unknown) {
  const text = String(value ?? "");
  if (words(node) !== text) node.content = text ? [{ type: "text", text }] : [];
}
const inv = "standard.inventory",
  equipped = "standard.equipped";
export function rowsOf(data: Page): Entry[] {
  const ids = data.properties[inv],
    worn = data.properties[equipped];
  return Array.isArray(ids)
    ? ids.map((id) => ({
        id,
        quantity: data.quantities?.[inv]?.[id] ?? 1,
        equipped: Array.isArray(worn) && worn.includes(id),
      }))
    : [];
}
export function seedDocument(
  w: Workspace,
  p: Page,
  notes?: Page,
  legacy = false,
) {
  const spec = definition(p).sheet;
  if (!spec?.document || p.documentVersion) return;
  const doc = embedded(p)?.doc ?? w.docs.get(p.id)!,
    added: Doc[] = [];
  const values = p.properties;
  const fields = spec.fields.filter(
    (f) =>
      f.section &&
      (legacy || p.typeId !== "five.spell" || f.id !== "five.damage"),
  );
  for (const name of new Set(fields.map((f) => f.section!))) {
    if (!legacy && section(doc, name)) continue;
    const rows = fields.filter((f) => f.section === name);
    const body = rows.map((f) => {
      const value = Object.hasOwn(values, f.id)
        ? values[f.id]
        : legacy
          ? ""
          : f.initial;
      return block(
        "tableRow",
        "",
        {},
        [f.name, String(value ?? "")].map((v) =>
          block("tableCell", "", {}, [block("paragraph", v)]),
        ),
      );
    });
    const t = block("table", "", {}, body);
    const h = heading(name);
    h.attrs!.tableId = t.attrs!.id;
    added.push(h, t);
  }
  if (legacy || !section(doc, "Portrait"))
    added.push(
      heading("Portrait"),
      block("image", "", {
        src: legacy ? (p.cover ?? "") : "",
        alt: "Portrait",
      }),
    );
  if (spec.placeable) {
    if (legacy || !section(doc, "Token"))
      added.push(
        heading("Token"),
        block("image", "", { src: p.tokenStyle?.art ?? "", alt: "Token" }),
      );
    if (p.tokenStyle) delete p.tokenStyle.art;
  }
  if (spec.inventory && (legacy || !section(doc, "Inventory")))
    added.push(
      heading("Inventory"),
      block("inventory", "", { rows: rowsOf(p) }),
    );
  if (
    spec.notes &&
    !legacy &&
    !section(doc, "Backstory") &&
    !doc.content?.some((n) => n.type !== "paragraph" || words(n))
  )
    added.push(heading("Backstory"), block("paragraph"));
  if (notes)
    added.push(
      heading("Player Notes"),
      block("databaseView", "", {
        objectId: notes.id,
        viewId: notes.database!.views[0].id,
      }),
    );
  if (legacy || !section(doc, "Description"))
    added.push(
      heading("Description"),
      block("paragraph", String(values["standard.description"] ?? "")),
    );
  if (
    doc.content?.some((n) => n.type !== "paragraph" || words(n)) &&
    doc.content[0]?.type !== "heading"
  )
    added.push(heading("Backstory"));
  doc.content = [...added, ...(doc.content ?? [])];
  if (!legacy && supportsAbilities(p) && !table(doc, "Abilities"))
    doc.content.push(
      block("databaseView", "", { objectId: p.id, viewId: grantsView }),
    );
  for (const f of spec.fields) delete values[f.id];
  delete values[equipped];
  if (p.quantities) delete p.quantities[inv];
  p.documentVersion = 1;
}
// Transient adapter for the sheet renderer and for new independent encounters.
// Mechanical fields are never persisted on the source page.
export function readSheet(w: Workspace, p: Page): Page {
  const data = readBase(w, p);
  const type = definition(p);
  if (p.database?.explicitOnly && w.enabled?.(type.packageId ?? "") !== false)
    type.composition?.project(w, data);
  return data;
}
// Retain document context only for the lifetime of a projected sheet.
const sources = new WeakMap<Page, Doc>();
export const sourceDocument = (p: Page) => embedded(p)?.doc ?? sources.get(p);
export function readBase(w: Workspace, p: Page): Page {
  const spec = definition(p).sheet;
  if (!spec?.document) return p;
  const doc = embedded(p)?.doc ?? w.docs.get(p.id)!;
  const data = {
    ...p,
    properties: { ...p.properties },
    quantities: { ...p.quantities },
  };
  sources.set(data, doc);
  for (const f of spec.fields) delete data.properties[f.id];
  for (const f of spec.fields) {
    const node = f.section
      ? cell(doc, f.section, f.name)
      : f.id === "standard.description"
        ? section(doc, "Description")?.direct.find(
            (n) => n.type === "paragraph",
          )
        : undefined;
    if (!node) continue;
    const raw = words(node);
    data.properties[f.id] =
      f.kind === "number"
        ? raw.trim() && Number.isFinite(Number(raw))
          ? Number(raw)
          : null
        : raw;
  }
  const rolls = grantCollection(p)?.entries?.flatMap(
    (e) => (e.instance?.properties.parts ?? []) as Activity["parts"],
  );
  if (
    rolls?.length &&
    (p.typeId === "five.spell" ||
      (p.typeId === "five.item" && !cell(doc, "5e • Item", "Damage")))
  )
    data.properties["five.damage"] = rolls.map(diceText).join(" + ");
  const rows: Entry[] | undefined = inventory(doc)?.attrs?.rows;
  if (
    rows &&
    (!p.database?.explicitOnly || p.database === grantCollection(p))
  ) {
    data.properties[inv] = rows.map((r) => r.id);
    data.properties[equipped] = rows.filter((r) => r.equipped).map((r) => r.id);
    data.quantities[inv] = Object.fromEntries(
      rows.map((r) => [r.id, r.quantity]),
    );
  }
  return data;
}
export function writeSheet(w: Workspace, p: Page, data: Page) {
  const spec = definition(p).sheet;
  if (!spec?.document) return;
  const doc = embedded(p)?.doc ?? w.docs.get(p.id)!,
    before = readSheet(w, p);
  const derived = definition(p).composition?.calculations(data);

  p.title = data.title;
  if (
    (p.typeId === "five.spell" || p.typeId === "five.item") &&
    grantCollection(p) &&
    data.properties["five.damage"] !== before.properties["five.damage"]
  ) {
    const rolls = grantCollection(p)!.entries!.flatMap(
      (e) => e.instance!.properties.parts as Activity["parts"],
    );
    const parsed = parseDice(String(data.properties["five.damage"] ?? ""));
    if (rolls.length === 1 && parsed) Object.assign(rolls[0], parsed);
  }
  for (const f of spec.fields) {
    if (
      data.properties[f.id] === before.properties[f.id] ||
      (derived &&
        derived[definition(p).composition!.derived[f.id]]?.value ===
          data.properties[f.id])
    )
      continue;
    const node = f.section
      ? cell(doc, f.section, f.name)
      : f.id === "standard.description"
        ? section(doc, "Description")?.direct.find(
            (n) => n.type === "paragraph",
          )
        : undefined;
    if (node) setText(node, data.properties[f.id]);
  }
  const db = inventory(doc);
  if (db && (!p.database?.explicitOnly || p.database === grantCollection(p)))
    db.attrs!.rows = rowsOf(data);
}

// Saving a new type is the explicit moment when visible table labels become
// its contract. Later edits to a page never change that contract.
export function captureSheet(doc: Doc, base: Sheet, group: string): Sheet {
  const fields: Sheet["fields"] = base.fields.filter((f) => !f.section);
  for (const h of doc.content ?? []) {
    if (h.type !== "heading") continue;
    const name = words(h);
    const t = table(doc, name);
    if (!t) continue;
    for (const row of t.content ?? []) {
      const [key, value] = row.content ?? [];
      if (!key || !value || key.type === "tableHeader") continue;
      const title = words(key).trim();
      if (!title) continue;
      const existing = base.fields.find(
        (f) =>
          f.section &&
          label(f.name) === label(title) &&
          !fields.some((a) => a.id === f.id),
      );
      const text = words(value);
      fields.push({
        ...existing,
        id: existing?.id ?? "custom." + uid(),
        name: title,
        section: name,
        kind:
          existing?.kind ??
          (text.trim() && Number.isFinite(Number(text)) ? "number" : "text"),
        options: existing?.options ?? [],
      });
    }
  }
  const { render, open, notecard, adjustHealth, ...serializable } = base;
  return { ...serializable, group, fields };
}

// Compare only the structure the current sheet actually reads. Edits to cell
// values, image sources and prose never require unlocking the page.
export function lostBinding(before: Doc, after: Doc, spec: Sheet) {
  if (!spec.document) return;
  for (const field of spec.fields) {
    if (
      field.section &&
      cell(before, field.section, field.name) &&
      !cell(after, field.section, field.name)
    )
      return field.section + " / " + field.name;
  }
  for (const heading of spec.ruleSections ?? []) {
    const header = (doc: Doc) =>
      table(doc, heading)?.content?.[0]?.content?.map(words) ?? [];
    const next = header(after);
    for (const col of header(before))
      if (!next.includes(col)) return heading + " / " + col;
  }
  const sources = [
    ["Portrait", "image"],
    ["Description", "paragraph"],
    ["Backstory", ""],
  ];
  if (spec.placeable) sources.push(["Token", "image"]);
  if (spec.notes) sources.push(["Player Notes", "databaseView"]);
  if (spec.inventory) sources.push(["Inventory", "inventory"]);
  for (const [title, type] of sources) {
    const from = section(before, title);
    if (!from) continue;
    const to = section(after, title);
    if (
      !to ||
      (type &&
        from.direct.some((n) => n.type === type) &&
        !to.direct.some((n) => n.type === type))
    )
      return title;
  }
}

function customizationWarning(field: string) {
  return (
    "Unlock this page?\n\nThe sheet uses “" +
    field +
    "”. Changing this template may affect what the sheet displays. Unlocking also allows future edits on this page."
  );
}

export async function allowCustomization(
  p: Page,
  field: string,
  ask: (text: string, submit: string) => boolean | Promise<boolean>,
  valid: () => boolean = () => true,
) {
  if (p.templateUnlocked) return valid();
  if (!(await ask(customizationWarning(field), "Unlock")) || !valid())
    return false;
  p.templateUnlocked = true;
  return true;
}
