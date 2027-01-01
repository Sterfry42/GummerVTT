import { abilityDefinitions, installAbilities } from "./abilities.ts";
import { composition, initialize, project } from "./components.ts";
import { bonus, slots } from "./pc.ts";
import { legacyItems } from "./policy.ts";
import { register, types, type Page, type PageType } from "./registry.ts";
import type { Sheet } from "./sheets.ts";
import type { Workspace } from "../storage.ts";
import { writeSheet, readSheet, table, words } from "../sections.ts";
import { fiveActions, verdict, installHealth } from "./fiveActions.ts";
import { appendRules, ruleSections, type Tables } from "./ruleTables.ts";
export type Record5 = {
  tables?: Tables;
  activities?: import("./fiveActions.ts").Activity[];
  id: string;
  name: string;
  group: string;
  kind: string;
  fields: Record<string, string | number>;
  text: string;
  grants: [number, string][];
};
import { abilities, key, modifier, proficiency } from "./fiveMath.ts";
export { abilities, key, modifier, proficiency };
const labels: Record<string, string> = {
  armorType: "Armor type",
  armor: "Armor value",
  armorBonus: "Magic bonus",
  dexCap: "Dexterity cap",
  con: "Constitution",
  wis: "Wisdom",
  cha: "Charisma",
  cr: "Challenge rating",
  hitDie: "Hit die",
  initialSpells: "Starting spells",
  spellsPerLevel: "Spells per level",
  race: "Species",
  npc: "Monster",
  feat: "Feature or feat",
  pc: "Player Character",
  success: "Death saves • successes",
  failure: "Death saves • failures",
};
const title = (k: string) => labels[k] ?? k[0].toUpperCase() + k.slice(1);
const templates: Record<string, PageType> = {};
function extend(kind: string, base: string, columns: string) {
  const parent = types.get("core." + base)!;
  const sheet: Sheet = {
    ...parent.sheet,
    document: true,
    ruleSections: kind === "pc" ? undefined : ruleSections,
    group: "5e · " + title(kind),
    fields: [
      ...(parent.sheet?.fields ?? [
        {
          id: key("description"),
          name: "Description",
          options: [],
          kind: "text" as const,
        },
      ]),
    ],
  };
  for (const name of columns.split(" ").filter(Boolean)) {
    const stat = abilities.includes(name);
    const number =
      stat ||
      [
        "armor",
        "armorBonus",
        "dexCap",
        "level",
        "success",
        "failure",
        "initialSpells",
        "spellsPerLevel",
        "speed",
        "cr",
      ].includes(name);
    sheet.fields.push({
      name: title(name),
      kind: number ? "number" : "text",
      id: key(name),
      options: [],
      section: stat ? "Attributes" : "5e • " + title(kind),
      initial:
        kind === "race" && name === "speed"
          ? 30
          : stat
            ? 10
            : name === "level" && kind === "pc"
              ? 1
              : number
                ? 0
                : "",
    });
  }
  sheet.notecard = (data) => {
    const order = [
      "class",
      "level",
      "hp",
      "max",
      "ac",
      "speed",
      "cr",
      "creature",
      "school",
      "casting",
      "range",
      "damage",
      "duration",
      "category",
      "price",
      "weight",
      "resources",
      "slots",
      "description",
    ].map(key);
    const values: Record<string, string> = {};
    const extra: import("../notecards.ts").Detail[] = [];
    if (kind === "pc") {
      const stats = composition(data)?.stats;
      if (stats)
        for (const [id, stat] of Object.entries(stats))
          if (
            ["Known weight", "Proficiency"].includes(id) ||
            id.endsWith("spell DC")
          )
            extra.push({
              id: "five." + id,
              label: id,
              value: String(stat.value),
            });
      if (
        [data.properties[key("wis")], data.properties[key("level")]].every(
          Number.isFinite,
        )
      )
        extra.push({
          id: "five.passive",
          label: "Passive Perception",
          value: String(10 + bonus(data, "wis", "Perception")),
        });
      if (String(data.properties[key("slots")]).includes("[5e slots] "))
        values[key("slots")] = slots(data)
          .counts.flatMap(([n, max]: number[], i: number) =>
            max ? [i + 1 + " - " + n + "/" + max] : [],
          )
          .join(", ");
    }
    return { order, values, extra };
  };
  templates["five." + kind] = {
    ...parent,
    parentTypeId: "core." + base,
    label: sheet.group,
    sheet,
  };
}
extend(
  "pc",
  "pc",
  "con wis cha class subclass race background level speed success failure skills saves slots resources spells",
);
templates["five.pc"].composition = {
  initialize,
  project,
  derived: { "standard.ac": "AC", "five.level": "Level" },
  calculations: (data) => composition(data)?.stats,
};
extend("npc", "generic", "con wis cha speed cr saves creature");
extend(
  "spell",
  "page",
  "level school classes casting range duration components materials damage",
);
for (const k of ["equipment", "weapon", "tool", "loot", "consumable"])
  extend(k, "item", "price damage");
for (const k of ["class", "subclass", "feat", "race", "background", "rule"])
  extend(
    k,
    "page",
    k === "class"
      ? "hitDie initialSpells spellsPerLevel"
      : k === "subclass"
        ? "parent"
        : k === "race"
          ? "speed"
          : "",
  );
extend(
  "item",
  "item",
  "category price damage armorType armor dexCap armorBonus",
);
for (const kind of legacyItems)
  Object.assign(templates["five." + kind], {
    legacy: true,
    parentTypeId: "five.item",
  });
for (const kind of ["item", "pc", "rule"])
  templates["five." + kind].replaces = "core." + kind;
templates["five.rule"].packageOnly = true;
templates["five.ability"] = {
  ...types.get("core.ability")!,
  parentTypeId: "core.ability",
  replaces: "core.ability",
  instanceDefinitions: abilityDefinitions,
};
templates["five.rule"].parentTypeId = "core.rule";
templates["five.npc"].replaces = "core.generic";
export function recordType(r: Record5) {
  return legacyItems.includes(r.kind) ? "five.item" : "five." + r.kind;
}
export const pkg = "five.revised";
register({
  id: pkg,
  actions: fiveActions,
  verdict,
  misses: (value) => value === "Miss",
  searchAliases: [
    ["ac", "armor class"],
    ["dc", "difficulty class"],
  ],
  name: "5e Revised",
  version: "6.1.2",
  types: templates,
  views: ["document", "database"],
  blocks: [],
});
installHealth();
export function materialize(
  w: Workspace,
  r: Record5,
  parent = w.scope ?? null,
) {
  const p = w.create(recordType(r), r.name, parent);
  p.semanticKey = r.id;
  const data = readSheet(w, p);
  for (const [k, v] of Object.entries(r.fields))
    data.properties[key(k)] = k === "weight" ? parseFloat(String(v)) : v;
  if (legacyItems.includes(r.kind))
    data.properties[key("category")] = title(r.kind);
  data.properties[key("description")] = r.text;
  writeSheet(w, p, data);
  if (r.activities?.length) {
    installAbilities(p, r.activities);
    if (
      p.typeId === "five.item" &&
      r.activities.length === 1 &&
      r.activities[0].parts.length === 1
    ) {
      const t = table(w.docs.get(p.id)!, "5e • Item");
      if (t)
        t.content = t.content?.filter(
          (row) => words(row.content![0]) !== "Damage",
        );
    }
  }
  appendRules(w.docs.get(p.id)!, r);
  return p;
}
export function features(rows: Record5[], p: Page) {
  const model = composition(p);
  if (model) return model.rules.granted;
  const get = (k: string) => p.properties[key(k)];
  const level = Number(get("level"));
  const ids = new Set(
    rows
      .filter(
        (r) =>
          ["class", "subclass", "race", "background"].includes(r.kind) &&
          r.name === get(r.kind) &&
          (r.kind !== "subclass" ||
            (level >= 3 &&
              r.fields.parent === String(get("class")).toLowerCase())),
      )
      .flatMap((r) =>
        r.grants.filter(([at]) => at <= level).map(([, id]) => id),
      ),
  );
  return rows.filter((r) => ids.has(r.id));
}
