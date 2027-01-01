import { activitiesOf, parseDice } from "./abilities.ts";
import { block, type Doc, type Page } from "./registry.ts";
import { table, words, sourceDocument } from "../sections.ts";
import type { Record5 } from "./revised.ts";
import type { Activity } from "./fiveActions.ts";
import { key } from "./fiveMath.ts";

export type Row = Record<string, string>;
export type Tables = Record<string, Row[]>;
export const ruleSections = [
  "Class rules",
  "Starting equipment",
  "Progression",
  "Training",
  "Choices",
  "Scaling",
  "Item choices",
  "Ability improvements",
  "Milestones",
  "Resources",
  "Modifiers",
  "Conditions",
  "Modifications",
  "Weapon options",
  "Spells",
  "Recovery",
  "Abilities",
  "Targeting",
  "Effects",
];
const str = (v: unknown) =>
  String(v ?? "").replaceAll("@item.level", "slot level");
export function ruleTables(r: Record5): Tables {
  return r.tables ?? {};
}

export function columns(rows: Row[]) {
  return Object.keys(rows[0]).filter(
    (k) => k === "Action" || rows.some((row) => row[k]),
  );
}
export function appendRules(doc: Doc, r: Record5) {
  for (const [name, rows] of Object.entries(ruleTables(r))) {
    if (!rows.length) continue;
    const names = columns(rows);
    const t = block(
      "table",
      "",
      {},
      [names, ...rows.map((row) => names.map((k) => row[k]))].map((values, i) =>
        block(
          "tableRow",
          "",
          {},
          values.map((v, j) => {
            const link =
              i &&
              ["Feature", "Spell", "Item"].includes(names[j]) &&
              /^(classes|spells|origins|equipment|feats)24\./.test(v);
            return block(i ? "tableCell" : "tableHeader", "", {}, [
              link
                ? block("paragraph", "", {}, [
                    {
                      type: "pageLink",
                      attrs: { objectId: "pkg:five.revised:" + v },
                    },
                  ])
                : block("paragraph", v),
            ]);
          }),
        ),
      ),
    );
    (doc.content ??= []).push(
      block("heading", name, { level: 2, tableId: t.attrs!.id }),
      t,
    );
  }
}

function readTables(doc: Doc) {
  const out: Tables = {};
  for (const name of ruleSections) {
    const t = table(doc, name);
    if (!t) continue;
    const [header, ...rows] = t.content ?? [];
    const keys = header?.content?.map(words) ?? [];
    out[name] = rows.map((row) =>
      Object.fromEntries(
        keys.map((k, i) => [
          k,
          String(
            row.content?.[i]?.content?.[0]?.content?.find(
              (n) => n.type === "pageLink",
            )?.attrs?.objectId ?? words(row.content?.[i] ?? {}),
          )
            .replace(/^pkg:five\.revised:/, "")
            .trim(),
        ]),
      ),
    );
  }
  return out;
}
// Only the original activity text and unsupported manual behavior need a fallback.
// Read edited values on every projection, including nested instance documents.
export function fromPage(p: Page, r: Record5 | undefined): Record5 | undefined {
  const doc = sourceDocument(p);
  if (!doc || !p.typeId.startsWith("five.")) return r;
  const tables = readTables(doc);
  const configured = activitiesOf(p);
  if (
    !configured &&
    !Object.keys(tables).length &&
    !["five.race", "five.class"].includes(p.typeId)
  )
    return r;
  const authored: Record5 = (configured ? undefined : r) ?? {
    id: p.id,
    kind:
      p.typeId === "five.item" && p.properties["five.category"] === "Weapon"
        ? "weapon"
        : p.typeId.slice(5),
    name: p.title,
    text: "",
    group: "Campaign",
    fields: {},
    grants: [],
  };
  const fields = { ...authored.fields };
  for (const k of [
    "level",
    "range",
    "casting",
    "damage",
    "parent",
    "initialSpells",
    "spellsPerLevel",
    "speed",
    "hitDie",
    "school",
    "classes",
    "duration",
    "components",
    "materials",
    "armorType",
    "armor",
    "armorBonus",
    "dexCap",
    "price",
    "weight",
  ]) {
    const v = p.properties[key(k)];
    if (typeof v === "string" || typeof v === "number") fields[k] = v;
  }
  for (const k of Object.keys(fields)) {
    const v = p.properties[key(k)];
    if (typeof v === "string" || typeof v === "number") fields[k] = v;
  }
  if (tables["Class rules"])
    fields.identifier = tables["Class rules"][0]?.Identifier ?? "";
  const edited = {
    ...authored,
    fields,
    tables,
    name: p.title,
    text: String(p.properties[key("description")] ?? authored.text),
  };
  if (tables.Progression)
    edited.grants = tables.Progression.filter(
      (row) => row.Optional === "No" && row.Feature,
    ).map((row) => [Number(row.Level), row.Feature]);
  if (configured) {
    // A configured Page is authoritative even when its final grant was removed.
    return { ...edited, id: p.id, activities: configured };
  }
  // Pre-Ability campaigns retain their editable, numbered Notebook tables.
  if (!tables.Abilities) return edited;
  edited.activities = tables.Abilities.map((row): Activity => {
    const original = authored.activities?.[Number(row.Action) - 1];
    const spell = tables.Spells?.find((s) => s.Action === row.Action);
    const recovery = tables.Recovery?.find((s) => s.Action === row.Action);
    const target = tables.Targeting?.find((t) => t.Action === row.Action);
    const range = target?.Range === "Range" ? str(fields.range) : target?.Range;
    const feet = /^(\d+)\s*ft\.?$/i.exec(range ?? "");
    let manual =
      !!original?.manual ||
      row.Manual === "Yes" ||
      !target ||
      !["attack", "damage", "save", "heal"].includes(row.Rule) ||
      !Number.isFinite(Number(row.Bonus || 0));
    const parts: Activity["parts"] = [];
    for (const effect of tables.Effects ?? []) {
      if (effect.Action !== row.Action) continue;
      const parsed = parseDice(
        effect.Amount === "Damage" ? str(fields.damage) : effect.Amount || "",
      );
      const scale = Number(effect["Dice per level"] || 0);
      if (!parsed || !Number.isInteger(scale) || scale < 0) {
        manual = true;
        continue;
      }
      parts.push({ ...parsed, mod: effect.Modifier === "Yes", scale });
    }
    if (original?.parts.length && !parts.length) manual = true;
    const size = Number(target?.Size);
    return {
      ...original,
      name: row.Name || p.title,
      kind: row.Rule,
      ability: row.Ability,
      attack: row.Attack || undefined,
      extra: Number(row.Bonus || 0),
      flat: row.Flat === "Yes",
      save: row.Save || undefined,
      dc: row.DC && Number.isFinite(+row.DC) ? +row.DC : row.DC,
      onSave: row.Success,
      timing: row.Timing,
      cost: spell?.Cost ?? row.Cost,
      recovery: recovery?.Recovery,
      castLevel: spell?.Level ? Number(spell.Level) : undefined,
      spellId: spell?.Spell,
      origin:
        range === "self" ? "self" : range === "touch" ? "touch" : undefined,
      distance: feet ? +feet[1] : range === "touch" ? 5 : undefined,
      shape: target?.Shape,
      units: target?.Units,
      size: size > 0 && Number.isFinite(size) ? size : undefined,
      sizeFormula:
        target?.Size && !Number.isFinite(size) ? target.Size : undefined,
      width: target?.Width,
      height: target?.Height,
      angle: target?.Angle,
      length: target?.Length,
      radius: target?.Radius,
      affects: target?.Affects,
      count: target?.Count,
      special: target?.Special,
      selfOnly: target?.Affects === "self",
      multiple: !!target?.Affects && target.Count !== "1",
      parts,
      manual,
    };
  });
  return edited;
}
