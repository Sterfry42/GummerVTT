import { lineages } from "./choices.ts";
import { readPicks, skillPlan } from "./advancement.ts";
import {
  abilities,
  key,
  modifier,
  proficiency,
  spellAbility,
} from "./fiveMath.ts";
import { grantCollection } from "./abilities.ts";
import { fromPage } from "./ruleTables.ts";
import {
  bonus,
  skills,
  trained,
  grantedTraining,
  manualTraining,
} from "./pc.ts";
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
import { groupFor, isType, legacyItems } from "./policy.ts";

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
    if (type) v.collection = groupFor(type);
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
      {
        ...view("identity", "Character Features", [
          "type",
          "level",
          "origin",
          "notes",
        ]),
        collection: "features",
      },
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
export function initialize(w: Workspace, p: Page, converting: boolean) {
  if (p.database) return;
  const doc = w.docs.get(p.id)!,
    data = readBase(w, p),
    db = components();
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
  // Standard characters may already carry items when the GM changes type.
  if (old && doc.content?.includes(old)) {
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
      t!.content!.splice(t!.content!.indexOf(row), 1);
    }
    if (f.id === "standard.ac" && !converting && data.properties[f.id] === 10)
      row.content![1].content![0].content = [];
  }

  p.database = db;
  const blocks = db.views
    .filter((v) => ["identity", "inventory", "spells"].includes(v.id))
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
  doc.content!.push(
    block("statistics", "", {
      id: p.id + "-statistics",
      sources: [],
      hideBase: true,
      rows: ["Level", "Proficiency", "AC", "STR save", "Known weight"].map(
        (name, i) => ({ id: "five-" + i, name, base: 0, metric: name }),
      ),
    }),
  );
}
export type Component = {
  entry: Membership;
  title: string;
  type: string;
  properties: Fields;
  configured?: boolean;
  record?: Record5;
};
export function resolveComponent(
  w: Workspace,
  e: Membership,
): Component | undefined {
  const { page: resolved, library: r } = resolveSource(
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
  const p = e.instance ?? resolved;
  if (!p || (!e.instance && !w.docs.has(p.id)) || p.typeId === "five.pc")
    return;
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
    configured: !!grantCollection(p),
    record: fromPage(data, compatible ? record : undefined),
  };
}
const projections = new WeakMap<
  Page,
  {
    parts: Component[];
    stats: Record<string, Calculation>;
    rules: ReturnType<typeof progression>;
  }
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
  const rules = progression(parts, level, (id) => {
    const target = w.pages.get(id);
    if (
      !target ||
      !w.docs.has(id) ||
      !["five.feat", "five.spell"].includes(target.typeId)
    )
      return;
    return fromPage(readBase(w, target), undefined);
  });
  warnings.push(...rules.warnings);
  const document = w.docs.get(p.id);
  if (document) {
    const plan = skillPlan(
      rules,
      readPicks(document),
      manualTraining(p, "skills"),
    );
    for (const choice of plan)
      for (const name of choice.valid) {
        const k =
          (choice.mode === "expertise" ? "expertise:" : "") +
          name.toLowerCase();
        rules.training.set(k, new Set([choice.source]));
      }
  }
  grantedTraining.set(p, rules.training);
  for (const [name, scale] of rules.scales) {
    if (Number.isFinite(scale.value))
      stats[name] = { value: scale.value, contributions: [scale] };
  }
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
    const ability =
      c.record?.tables?.["Class rules"]?.[0]?.Casting ??
      spellAbility[String(c.record?.fields.identifier ?? "")];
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
  projections.set(p, { parts, stats, rules });
}
// Traverse independently per owner. Level gates use the owning class even
// when a subclass grants a feature which in turn grants spells.
export function progression(
  parts: Component[],
  level: number,
  campaignRecord?: (id: string) => Record5 | undefined,
) {
  const granted = new Map<string, Record5>();
  const origins = new Map<string, Set<string>>();
  const training = new Map<string, Set<string>>();
  const choices: {
    source: string;
    name: string;
    count: number;
    mode: string;
    options: string[];
  }[] = [];
  const scales = new Map<
    string,
    { value: number; label: string; source: string; at: number }
  >();
  const warnings: string[] = [];
  const primary = parts.find((c) => c.type === "five.class");
  for (const part of parts) {
    const root = part.record;
    if (!root || (!roles.includes(root.kind) && root.kind !== "feat")) continue;
    const owner =
      root.kind === "subclass"
        ? parts.find(
            (c) =>
              c.type === "five.class" &&
              c.record?.fields.identifier === root.fields.parent,
          )
        : part;
    if (!owner) continue;
    const n =
      owner.type === "five.class"
        ? Number(owner.entry.values["local.level"] ?? 1)
        : level;
    const subclass = owner.record?.tables?.Milestones?.find(
      (row) => row.Rule === "Subclass",
    );
    if (root.kind === "subclass" && n < Number(subclass?.Level ?? 3)) continue;
    const eligible = (row: Record<string, string>) =>
      Number(row.Level ?? 0) <= n &&
      (!row.Applies ||
        row.Applies === "all" ||
        row.Applies === (owner === primary ? "primary" : "secondary"));
    const active = new Set<string>(),
      visited = new Set<string>();
    function visit(r: Record5) {
      if (visited.has(r.id)) return;
      active.add(r.id);
      const source = r === root ? part.title : part.title + " → " + r.name;
      for (const row of r.tables?.Training ?? []) {
        if (!eligible(row) || !row.Grant || row.Mode !== "default") continue;
        const trait = row.Grant.toLowerCase();
        const sources = training.get(trait) ?? new Set<string>();
        sources.add(source);
        training.set(trait, sources);
      }
      for (const row of r.tables?.Choices ?? []) {
        if (!eligible(row)) continue;
        choices.push({
          source,
          name: row.Name,
          mode: row.Mode,
          count: Number(row.Count),
          options: (row.Options ?? "")
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
        });
      }
      for (const row of r.tables?.Scaling ?? []) {
        const name = part.title + " · " + row.Statistic;
        if (
          eligible(row) &&
          row.Value &&
          Number(row.Level) > (scales.get(name)?.at ?? -1)
        )
          scales.set(name, {
            value: Number(row.Value),
            label: source,
            source: part.entry.source,
            at: Number(row.Level),
          });
      }
      const rows =
        r.tables?.Progression ??
        r.grants.map(([at, id]) => ({
          Level: String(at),
          Feature: id,
          Optional: "No",
        }));
      for (const row of rows) {
        if (!eligible(row) || row.Optional !== "No") continue;
        const child =
          definitions.get(row.Feature) ?? campaignRecord?.(row.Feature);
        if (!child) {
          const choices = lineages[r.id];
          if (
            choices &&
            [
              "origins24.phbsptGnomishLin",
              "origins24.phbsptElvenLinea",
            ].includes(row.Feature)
          ) {
            if (!parts.some((c) => choices.includes(c.record?.id ?? "")))
              warnings.push(source + " · Choose a lineage under Species.");
          } else if (!/\.\w*unarmedstrike$/i.test(row.Feature))
            warnings.push(
              source +
                " · A linked feature is missing. Check the source rule with your GM.",
            );
          continue;
        }
        if (active.has(child.id)) {
          warnings.push(source + " · Circular grant " + child.name);
          continue;
        }
        const from = origins.get(child.id) ?? new Set<string>();
        from.add(source);
        origins.set(child.id, from);
        granted.set(child.id, child);
        visit(child);
      }
      active.delete(r.id);
      visited.add(r.id);
    }
    visit(root);
  }
  return {
    granted: [...granted.values()],
    origins,
    training,
    choices,
    scales,
    warnings,
  };
}
export function trainingChoices(p: Page) {
  const existing = trained(p, "skills");
  return (composition(p)?.rules.choices ?? []).map((choice) => ({
    ...choice,
    eligible: choice.options.filter((option) => {
      if (!Object.values(skills).some((group) => group.includes(option)))
        return true;
      return (
        existing.has(option.toLowerCase()) === (choice.mode === "expertise")
      );
    }),
  }));
}
