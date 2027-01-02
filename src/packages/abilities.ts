import type { Activity } from "./fiveActions.ts";
import type { Page, InstanceDefinition } from "./registry.ts";
import type { Instance } from "../instances.ts";
import type { Membership } from "../membership.ts";
import type { Database } from "../catalog.ts";

// The definition is owned by the package. Only the exposed values travel with a grant.
const descriptions: Record<string, [string, string]> = {
  attack: ["Attack", "Roll against the target’s AC. Damage is held on a miss."],
  save: [
    "Saving throw",
    "Request a save and roll any associated damage. Choose the outcome for each recipient.",
  ],
  damage: ["Damage", "Roll one or more damage expressions."],
  heal: ["Healing", "Roll healing for a recipient."],
  utility: ["Utility", "Post instructions for the table to resolve."],
  cast: ["Cast spell", "Describe a spell granted by another source."],
  summon: ["Summon", "Describe the creatures or objects to bring into play."],
  check: ["Check", "Describe the required check."],
  enchant: ["Enchant", "Describe an enchantment and its duration."],
  teleport: [
    "Teleport",
    "Describe the destination and move the token manually.",
  ],
  transform: ["Transform", "Describe the form and apply the change manually."],
  forward: ["Linked action", "Resolve using the referenced action."],
};
const automatic = new Set(["attack", "save", "damage", "heal"]);
const numbers = new Set([
  "distance",
  "size",
  "angle",
  "extra",
  "castLevel",
  "dc",
  "rangeValue",
]);
const flags = new Set([
  "manual",
  "flat",
  "choice",
  "contiguous",
  "multiple",
  "selfOnly",
  "useSpellRange",
]);
const labels: Record<string, string> = {
  name: "Action name",
  text: "Instructions",
  timing: "Timing",
  cost: "Cost",
  recovery: "Recovery",
  ability: "Ability modifier",
  attack: "Attack type",
  extra: "Attack bonus",
  flat: "Flat attack bonus",
  save: "Saving throw",
  dc: "DC",
  onSave: "On success",
  parts: "Rolls",
  origin: "Origin",
  distance: "Range (ft)",
  shape: "Shape",
  size: "Size",
  units: "Units",
  width: "Width",
  height: "Height",
  angle: "Angle",
  length: "Length",
  radius: "Radius",
  affects: "Affects",
  count: "Target count",
  special: "Special targeting",
  spellId: "Spell reference",
  castLevel: "Cast level",
  sizeFormula: "Size formula",
  rangeValue: "Source range",
  rangeUnits: "Range units",
  choice: "Choose targets",
  contiguous: "Contiguous",
  multiple: "Multiple targets",
  selfOnly: "Self only",
  useSpellRange: "Use spell range",
  manual: "Resolve manually",
};
export const abilityDefinitions = new Map<string, InstanceDefinition>(
  Object.entries(descriptions).map(([kind, [title, description]]) => [
    "five.ability." + kind,
    {
      title,
      description,
      fields: Object.entries(labels).map(([id, label]) => ({
        id,
        label,
        kind:
          id === "parts"
            ? "rolls"
            : flags.has(id)
              ? "check"
              : numbers.has(id) &&
                  !["dc", "castLevel", "rangeValue", "angle"].includes(id)
                ? "number"
                : "text",
      })),
      defaults: {
        name: "",
        ability: "spell",
        extra: 0,
        flat: false,
        manual: !automatic.has(kind),
        multiple: false,
        selfOnly: false,
        parts: [],
        ...(kind === "attack" ? { attack: "melee" } : {}),
        ...(kind === "save"
          ? { save: "dex", dc: "spellcasting", onSave: "half" }
          : {}),
      },
    },
  ]),
);
export const grantsView = "five.grants";
export const supportsAbilities = (p: Page) =>
  /^five\.(spell|item|npc|feat|class|subclass|race|background|weapon|equipment|consumable|tool|loot)$/.test(
    p.typeId,
  );
export const grantCollection = (p: Page) =>
  p.database?.defaultType === "five.ability"
    ? p.database
    : p.collections?.grants;

export function ensureGrants(p: Page) {
  const existing = grantCollection(p);
  if (existing) return existing;
  return ((p.collections ??= {}).grants = abilityCollection());
}
export function abilityCollection(): Database {
  return {
    version: 2,
    explicitOnly: true,
    defaultKind: "instance",
    defaultType: "five.ability",
    entries: [],
    localFields: [],
    views: [
      {
        id: grantsView,
        name: "Grants",
        layout: "table",
        scope: "children",
        columns: ["title"],
        rules: [],
        sort: "",
        desc: false,
      },
    ],
  };
}
export function abilityDocument(description: string) {
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: description }] },
    ],
  };
}
export function grant(kind: string, activity?: Activity): Membership {
  const semanticKey = "five.ability." + kind;
  const def = abilityDefinitions.get(semanticKey);
  if (!def) throw Error("Unknown ability " + kind);
  const id = crypto.randomUUID();
  const instance: Instance = {
    id,
    semanticKey,
    typeId: "five.ability",
    origin: "pkg:five.revised:" + semanticKey,
    title: def.title,
    parentId: null,
    createdBy: "five.revised",
    updatedBy: "five.revised",
    createdAt: 0,
    updatedAt: 0,
    revision: 0,
    properties: structuredClone(
      activity
        ? Object.fromEntries(
            def.fields.flatMap(({ id }) => {
              const value = activity[id as keyof Activity];
              return value == null ? [] : [[id, value]];
            }),
          )
        : def.defaults,
    ),
    doc: abilityDocument(def.description),
  };
  return { id: crypto.randomUUID(), source: id, values: {}, instance };
}
export function installAbilities(p: Page, moves: Activity[]) {
  const entries = moves.map((a) => grant(a.kind, a));
  ensureGrants(p).entries = entries;
}
export function validAbility(p: Page) {
  const def = abilityDefinitions.get(p.semanticKey ?? "");
  if (
    !def ||
    p.typeId !== "five.ability" ||
    p.database ||
    p.collections ||
    p.title !== def.title ||
    !p.properties
  )
    return false;
  const v = p.properties;
  if (
    typeof v.ability !== "string" ||
    typeof v.flat !== "boolean" ||
    typeof v.manual !== "boolean" ||
    !Number.isFinite(v.extra)
  )
    return false;
  if (
    !Array.isArray(v.parts) ||
    !v.parts.every(
      (part) =>
        part &&
        Number.isInteger(part.count) &&
        part.count >= 1 &&
        part.count <= 100 &&
        Number.isInteger(part.sides) &&
        part.sides >= 2 &&
        part.sides <= 1000 &&
        Number.isInteger(part.bonus) &&
        typeof part.type === "string" &&
        typeof part.mod === "boolean" &&
        (part.scale == null ||
          (Number.isInteger(part.scale) && part.scale >= 0)),
    )
  )
    return false;
  return Object.entries(v).every(
    ([k, x]) =>
      Object.hasOwn(labels, k) &&
      (k === "parts" ||
        (flags.has(k)
          ? typeof x === "boolean"
          : (numbers.has(k) && Number.isFinite(x)) ||
            (typeof x === "string" &&
              (!numbers.has(k) ||
                ["dc", "castLevel", "rangeValue", "angle"].includes(k))))),
  );
}
export function activitiesOf(p: Page): Activity[] | undefined {
  const db = grantCollection(p);
  if (!db) return;
  return (db.entries ?? []).map(({ instance: i }) => {
    if (!i || !validAbility(i)) throw Error("Invalid ability instance");
    const kind = i.semanticKey!.slice("five.ability.".length);
    const a = { ...i.properties, kind } as Activity;
    if (!automatic.has(kind)) a.manual = true;
    if (!a.name) a.name = p.title;
    if (a.useSpellRange && p.typeId === "five.spell") {
      const range = String(p.properties["five.range"] ?? "");
      const ft = /^(\d+)\s*ft\.?$/i.exec(range);
      if (ft || range === "self" || range === "touch") {
        a.distance = ft ? Number(ft[1]) : range === "touch" ? 5 : undefined;
        a.origin = ft ? undefined : range;
      }
    }
    return a;
  });
}
export function diceText(p: Activity["parts"][number]) {
  return (
    p.count +
    "d" +
    p.sides +
    (p.bonus ? (p.bonus > 0 ? "+" : "") + p.bonus : "") +
    (p.type ? " " + p.type : "")
  );
}
export function parseDice(s: string) {
  const m = /^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?(?:\s+([a-z][a-z /-]*))?$/i.exec(
    s.trim(),
  );
  if (!m || +m[1] < 1 || +m[1] > 100 || +m[2] < 2 || +m[2] > 1000) return;
  return {
    count: +m[1],
    sides: +m[2],
    bonus: Number((m[3] || "") + (m[4] || 0)),
    type: m[5] || "",
  };
}
