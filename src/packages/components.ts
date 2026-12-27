import {
  abilities,
  key,
  modifier,
  proficiency,
  spellAbility,
} from "./fiveMath.ts";
import { bonus, skills } from "./pc.ts";
import { block, definition, type Page, type Fields } from "./registry.ts";
import type { Record5 } from "./revised.ts";
import type { Workspace } from "../storage.ts";
import { newView, type Field, type Database } from "../catalog.ts";
import {
  resolveSource,
  link,
  type Membership,
  type Calculation,
} from "../membership.ts";
import { readBase, table, words, inventory, rowsOf } from "../sections.ts";
import { isType, legacyItems } from "./policy.ts";

export const prefix = "pkg:five.revised:";
export const definitions = new Map<string, Record5>();
export const local = (name: string) => "local." + name;
export const roles = ["class", "subclass", "race", "background"];
const columns: [string, string, Field["kind"], unknown?][] = [
  ["level", "Class level", "number", 1],
  ["quantity", "Quantity", "number", 1],
  ["equipped", "Equipped", "check", false],
  ["attuned", "Attuned", "check", false],
  ["prepared", "Prepared", "check", false],
  ["slot", "Slot", "text"],
  ["notes", "Notes", "text"],
  ["origin", "Granted by", "relation"],
];
export function components(): Database {
  const localFields = columns.map(([id, name, kind, fallback]) => ({
    id: local(id),
    kind,
    name,
    options: [],
    fallback,
    reserved: true,
    ...(kind === "number"
      ? { min: 1, step: 1, ...(id === "level" ? { max: 20 } : {}) }
      : {}),
    appliesTo:
      id === "level"
        ? "five.class"
        : id === "prepared"
          ? "five.spell"
          : ["quantity", "equipped", "slot", "attuned"].includes(id)
            ? "core.item"
            : undefined,
  }));
  function view(id: string, name: string, columns: string[], type?: string) {
    const v = newView(name);
    v.id = id;
    v.columns = columns.map((k) =>
      k === "type" || k.startsWith("calc.") ? k : local(k),
    );
    if (type) v.rules = [{ key: "type", op: "eq", value: type }];
    if (id === "equipment" || id === "prepared")
      v.rules.push({
        key: local(id === "equipment" ? "equipped" : "prepared"),
        op: "eq",
        value: "true",
      });
    return v;
  }
  return {
    version: 2,
    explicitOnly: true,
    members: [],
    entries: [],
    localFields,
    views: [
      view("all", "All components", [
        "type",
        "level",
        "quantity",
        "equipped",
        "prepared",
        "notes",
      ]),
      view("classes", "Classes", ["level", "notes"], "five.class"),
      view(
        "inventory",
        "Inventory",
        [
          "quantity",
          "calc.standard.weight",
          "equipped",
          "attuned",
          "slot",
          "notes",
        ],
        "core.item",
      ),
      view("equipment", "Equipped", ["slot", "calc.five.armor"], "core.item"),
      view(
        "spells",
        "Spellbook",
        ["calc.five.level", "calc.five.school", "prepared", "notes"],
        "five.spell",
      ),
      view("prepared", "Prepared", ["calc.five.level", "notes"], "five.spell"),
      view("features", "Features", ["origin", "notes"], "five.feat"),
    ],
  };
}
function legacyLink(
  db: Database,
  kind: string,
  name: string,
  values: Fields = {},
) {
  const found = [...definitions.values()].filter(
    (r) => r.kind === kind && r.name.toLowerCase() === name.toLowerCase(),
  );
  const id = "component-" + db.entries!.length;
  const e = link(
    db,
    found.length === 1 ? prefix + found[0].id : "missing:" + kind + ":" + id,
    values,
    id,
  );
  if (found.length !== 1) e.unresolved = kind + " · " + name;
  return e;
}
export function initialize(w: Workspace, p: Page, legacy: boolean) {
  if (p.database) return;
  const doc = w.docs.get(p.id)!,
    data = readBase(w, p),
    db = components();
  const get = (name: string) =>
    String(data.properties["five." + name] ?? "").trim();
  for (const kind of roles)
    if (get(kind))
      legacyLink(
        db,
        kind,
        get(kind),
        kind === "class" ? { "local.level": Number(get("level")) || 1 } : {},
      );
  for (const spell of get("spells")
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean))
    legacyLink(db, "spell", spell, { "local.prepared": true });
  for (const r of inventory(doc)?.attrs?.rows ?? rowsOf(data))
    link(
      db,
      r.id,
      {
        "local.quantity": r.quantity ?? 1,
        "local.equipped": r.equipped ?? false,
      },
      "gear-" + db.entries!.length,
    );
  const old = inventory(doc);
  // Keep the original blocks for recovery, outside the active document.
  const archived = [];
  if (old && doc.content?.includes(old)) {
    archived.push(old);
    doc.content.splice(doc.content.indexOf(old), 1);
  }
  for (const f of definition(p).sheet!.fields) {
    if (!f.section) continue;
    const t = table(doc, f.section);
    const row = t?.content?.find(
      (r) =>
        r.content?.[0] &&
        words(r.content[0]).trim().toLowerCase() === f.name.toLowerCase(),
    );
    if (!row) continue;
    if (
      [...roles, "spells"].includes(f.id.slice(5)) &&
      f.id.startsWith("five.")
    ) {
      archived.push(row);
      t!.content!.splice(t!.content!.indexOf(row), 1);
    }
    if (f.id === "standard.ac" && !legacy && data.properties[f.id] === 10)
      row.content![1].content![0].content = [];
  }
  if (legacy) p.properties["five.migrationBackup"] = archived;
  p.database = db;
  const blocks = db.views
    .filter((v) => ["all", "inventory", "spells"].includes(v.id))
    .flatMap((v) => [
      block("heading", v.id === "inventory" ? "Carried items" : v.name, {
        level: 2,
        id: p.id + "-heading-" + v.id,
      }),
      block("databaseView", "", {
        id: p.id + "-view-" + v.id,
        objectId: p.id,
        viewId: v.id,
      }),
    ]);
  const at = doc.content!.findIndex(
    (n) => n.type === "heading" && words(n) === "Inventory",
  );
  if (at >= 0 && old) {
    doc.content!.splice(at + 1, 0, blocks[3]);
    blocks.splice(2, 2);
  }
  doc.content!.push(...blocks);
}
export type Component = {
  entry: Membership;
  title: string;
  type: string;
  properties: Fields;
  record?: Record5;
};
export function resolveComponent(
  w: Workspace,
  e: Membership,
): Component | undefined {
  const { page: p, library: r } = resolveSource(
    e.source,
    w.pages ?? new Map(),
    (id) =>
      id.startsWith(prefix) && w.enabled?.("five.revised") !== false
        ? definitions.get(id.slice(prefix.length))
        : undefined,
    w.referencePages,
  );
  if (r) {
    return {
      entry: e,
      title: r.name,
      type: legacyItems.includes(r.kind) ? "five.item" : "five." + r.kind,
      record: r,
      properties: Object.fromEntries(
        Object.entries(r.fields).map(([k, v]) => [
          k === "weight" ? "standard.weight" : "five." + k,
          k === "weight" ? parseFloat(String(v)) : v,
        ]),
      ),
    };
  }
  if (!p || !w.docs.has(p.id) || p.typeId === "five.pc" || p.database) return;
  const data = readBase(w, p);
  const record = definitions.get(p.semanticKey ?? "");
  const compatible =
    record &&
    (p.typeId === "five." + record.kind ||
      (legacyItems.includes(record.kind) && isType(p.typeId, "core.item")));
  return {
    entry: e,
    title: p.title,
    type: p.typeId,
    properties: data.properties,
    record: compatible ? record : undefined,
  };
}
const projections = new WeakMap<
  Page,
  { parts: Component[]; stats: Record<string, Calculation> }
>();
export const composition = (p: Page) => projections.get(p);
export function project(w: Workspace, p: Page) {
  const parts: Component[] = [],
    warnings: string[] = [];
  for (const e of p.database!.entries ?? []) {
    const part = resolveComponent(w, e);
    if (part) parts.push(part);
    else warnings.push(e.unresolved ?? "Unavailable component");
  }
  const a = p.properties,
    stats: Record<string, Calculation> = {};
  const classes = parts.filter((c) => c.type === "five.class");
  for (const kind of roles)
    a["five." + kind] = parts
      .filter((c) => c.type === "five." + kind)
      .map((c) => c.title)
      .join(" / ");
  const levels = classes.map((c) => ({
    label: c.title,
    value: Number(c.entry.values["local.level"] ?? 1),
    source: c.entry.source,
  }));
  const level = levels.length
    ? levels.reduce((s, c) => s + c.value, 0)
    : Number(a["five.level"] || 1);
  a["five.level"] = level;
  stats.Level = {
    value: level,
    contributions: levels.length
      ? levels
      : [{ label: "Manual level", value: level }],
  };
  if (classes.length > 1)
    warnings.push(
      "Multiclass · set slots, HP and progression choices manually",
    );
  if (
    level > 20 ||
    levels.some((c) => !Number.isInteger(c.value) || c.value < 1)
  )
    warnings.push("Check class levels");
  const prof = proficiency(level);
  stats.Proficiency = {
    value: prof,
    contributions: [{ label: "Total level", value: level }],
  };
  for (const ability of abilities) {
    const score = a[key(ability)];
    if (typeof score !== "number") {
      warnings.push("Missing " + ability.toUpperCase() + " score");
      continue;
    }
    const mod = modifier(score);
    stats[ability.toUpperCase()] = {
      value: mod,
      contributions: [{ label: "Score", value: score }],
    };
    for (const skill of ["save", ...(skills[ability] ?? [])]) {
      const value = bonus(p, ability, skill);
      stats[skill === "save" ? ability.toUpperCase() + " save" : skill] = {
        value,
        contributions: [
          { label: ability.toUpperCase(), value: mod },
          { label: "Training", value: value - mod },
        ],
      };
    }
  }
  for (const c of classes) {
    const ability = spellAbility[String(c.record?.fields.identifier ?? "")];
    if (!ability || !stats[ability.toUpperCase()]) continue;
    const mod = bonus(p, ability);
    const contributions = [
      { label: ability.toUpperCase(), value: mod, source: c.entry.source },
      { label: "Proficiency", value: prof },
    ];
    stats[c.title + " spell attack"] = { value: mod + prof, contributions };
    stats[c.title + " spell DC"] = {
      value: 8 + mod + prof,
      contributions: [{ label: "Base", value: 8 }, ...contributions],
    };
  }
  const dex = stats.DEX?.value ?? 0;
  const items = parts.filter(
    (c) =>
      isType(c.type, "core.item") &&
      Number(c.entry.values["local.quantity"] ?? 1) > 0,
  );
  for (const c of items) {
    if (
      c.entry.values["local.equipped"] !== true ||
      c.record?.kind !== "weapon"
    )
      continue;
    for (const activity of c.record.activities ?? []) {
      if (!activity.attack || activity.manual || activity.flat) continue;
      const ab =
        activity.ability === "best"
          ? bonus(p, "dex") > bonus(p, "str")
            ? "dex"
            : "str"
          : activity.ability;
      const mod = bonus(p, ab);
      if (Number.isFinite(mod))
        stats[c.title + " " + activity.attack + " attack"] = {
          value: mod + prof + activity.extra,
          contributions: [
            { label: ab.toUpperCase(), value: mod },
            { label: "Proficiency", value: prof },
            { label: c.title, value: activity.extra, source: c.entry.source },
          ],
        };
    }
  }
  const weights = items.map((c) => ({
    label: c.title,
    value:
      Number(c.properties["standard.weight"] || 0) *
      Number(c.entry.values["local.quantity"] ?? 1),
    source: c.entry.source,
  }));
  stats["Known weight"] = {
    value: weights.reduce((s, c) => s + c.value, 0),
    contributions: weights,
  };
  const armor = items
    .filter((c) => c.entry.values["local.equipped"] === true)
    .map((c) => {
      const get = (k: string) =>
        Object.hasOwn(c.properties, "five." + k)
          ? c.properties["five." + k]
          : c.record?.fields[k];
      return {
        label: c.title,
        source: c.entry.source,
        value: Number(get("armor")) + Number(get("armorBonus") || 0),
        type: get("armorType"),
        cap: get("dexCap"),
      };
    })
    .filter((x) => Number.isFinite(x.value) && x.value > 0);
  const suits = armor.filter((x) =>
      ["light", "medium", "heavy"].includes(String(x.type)),
    ),
    shields = armor.filter((x) => x.type === "shield");
  if (suits.length > 1 || shields.length > 1)
    warnings.push("Conflicting equipment · using first armor and shield");
  const suit = suits[0];
  const contributions: Calculation["contributions"] =
    a["standard.ac"] != null
      ? [{ label: "Manual base AC", value: Number(a["standard.ac"]) }]
      : [
          suit ?? { label: "Unarmored", value: 10 },
          {
            label: "Dexterity",
            value:
              suit?.type === "heavy"
                ? 0
                : Math.min(dex, Number(suit?.cap ?? Infinity)),
          },
        ];
  if (shields.length) contributions.push(shields[0]);
  a["standard.ac"] = contributions.reduce((s, x) => s + x.value, 0);
  stats.AC = { value: Number(a["standard.ac"]), contributions, warnings };
  projections.set(p, { parts, stats });
}
export function grants(parts: Component[], level: number) {
  const out = new Map<string, Record5>();
  for (const c of parts) {
    if (!roles.includes(c.type.slice(5)) || !c.record) continue;
    const owner =
      c.type === "five.subclass"
        ? parts.find(
            (x) =>
              x.type === "five.class" &&
              x.record?.fields.identifier === c.record?.fields.parent,
          )
        : c;
    if (!owner) continue;
    const n =
      owner.type === "five.class"
        ? Number(owner.entry.values["local.level"] ?? 1)
        : level;
    if (c.type === "five.subclass" && n < 3) continue;
    for (const [at, id] of c.record.grants) {
      const r = definitions.get(id);
      if (at <= n && r) out.set(id, r);
    }
  }
  return [...out.values()];
}
