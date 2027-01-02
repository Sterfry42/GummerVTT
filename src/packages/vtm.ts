import { register, type Fields, type Page } from "./registry.ts";
import { roll } from "../dice.ts";

export const v5 = "vtm.v5";
export const vampire = "vtm.pc";
export const key = (name: string) =>
  "vtm." + name[0].toLowerCase() + name.slice(1).replaceAll(" ", "");
export const attributes =
  "Strength Dexterity Stamina Charisma Manipulation Composure Intelligence Wits Resolve".split(
    " ",
  );
export const skills = [
  "Athletics",
  "Brawl",
  "Craft",
  "Drive",
  "Firearms",
  "Larceny",
  "Melee",
  "Stealth",
  "Survival",
  "Animal Ken",
  "Etiquette",
  "Insight",
  "Intimidation",
  "Leadership",
  "Performance",
  "Persuasion",
  "Streetwise",
  "Subterfuge",
  "Academics",
  "Awareness",
  "Finance",
  "Investigation",
  "Medicine",
  "Occult",
  "Politics",
  "Science",
  "Technology",
];
export const clans: Record<string, string[]> = {
  "Banu Haqim": ["Blood Sorcery", "Celerity", "Obfuscate"],
  Brujah: ["Celerity", "Potence", "Presence"],
  Gangrel: ["Animalism", "Fortitude", "Protean"],
  Hecata: ["Auspex", "Fortitude", "Oblivion"],
  Lasombra: ["Dominate", "Oblivion", "Potence"],
  Malkavian: ["Auspex", "Dominate", "Obfuscate"],
  Ministry: ["Obfuscate", "Presence", "Protean"],
  Nosferatu: ["Animalism", "Obfuscate", "Potence"],
  Ravnos: ["Animalism", "Obfuscate", "Presence"],
  Salubri: ["Auspex", "Dominate", "Fortitude"],
  Toreador: ["Auspex", "Celerity", "Presence"],
  Tremere: ["Auspex", "Blood Sorcery", "Dominate"],
  Tzimisce: ["Animalism", "Dominate", "Protean"],
  Ventrue: ["Dominate", "Fortitude", "Presence"],
};
export const disciplines = [...new Set(Object.values(clans).flat())].sort();
clans.Caitiff = disciplines;
export const patterns: Record<string, number[]> = {
  Balanced: [7, 5, 3, 0],
  Specialist: [3, 3, 3, 1],
  "Jack of all trades": [10, 8, 1, 0],
};
export const attributePattern = [1, 4, 3, 1];
export const identity = [
  "Concept",
  "Clan",
  "Sire",
  "Generation",
  "Predator type",
  "Ambition",
  "Desire",
];
export const details = [
  "Specialties",
  "Powers",
  "Advantages",
  "Flaws",
  "Convictions",
  "Touchstones",
  "Predator effects",
];
export const state: Record<string, number> = {
  Hunger: 1,
  Humanity: 7,
  Stains: 0,
  "Blood Potency": 1,
  "Health superficial": 0,
  "Health aggravated": 0,
  "Willpower superficial": 0,
  "Willpower aggravated": 0,
  Experience: 0,
};
function fields(section: string, names: string[], initial: string | number) {
  return names.map((name) => ({
    section,
    name,
    id: key(name),
    kind: typeof initial === "number" ? ("number" as const) : ("text" as const),
    initial,
    options: [],
  }));
}
register({
  id: v5,
  name: "Vampire: The Masquerade · V5",
  version: "0.1",
  views: ["document", "database"],
  blocks: [],
  types: {
    [vampire]: {
      parentTypeId: "core.pc",
      label: "V5 · Vampire",
      icon: "user",
      defaultView: "document",
      expected: [],
      suggested: [],
      sheet: {
        group: "V5 · Vampires",
        document: true,
        placeable: true,
        notes: true,
        fields: [
          ...fields("Identity", identity, ""),
          ...Object.entries(state).flatMap(([name, value]) =>
            fields("Tracks", [name], value),
          ),
          ...fields("Attributes", attributes, 1),
          ...fields("Skills", skills, 0),
          ...fields("Disciplines", disciplines, 0),
          ...fields("Chronicle", details, ""),
        ],
      },
    },
    "vtm.rule": {
      parentTypeId: "core.rule",
      packageOnly: true,
      label: "V5 · Rule",
      icon: "book-open",
      defaultView: "document",
      expected: [],
      suggested: [],
      sheet: {
        group: "V5 · Rules",
        document: true,
        fields: [
          {
            id: "standard.description",
            name: "Description",
            kind: "text",
            options: [],
          },
        ],
      },
    },
  },
});
export function dots(f: Fields, name: string) {
  return Number(f[key(name)] ?? 0);
}
export function tracks(f: Fields) {
  return {
    Health: 3 + dots(f, "Stamina"),
    Willpower: dots(f, "Resolve") + dots(f, "Composure"),
  };
}
export function allocation(f: Fields, names: string[], pattern: number[]) {
  const scores = names.map((n) => dots(f, n));
  return pattern.map(
    (limit, i) => limit - scores.filter((v) => v === i + 1).length,
  );
}
export function creationErrors(f: Fields, style: string) {
  const errors: string[] = [];
  for (const [names, pattern, title] of [
    [attributes, attributePattern, "Attributes"],
    [skills, patterns[style], "Skills"],
  ] as const) {
    if (
      !pattern ||
      allocation(f, names, pattern).some(Boolean) ||
      names.some(
        (n) =>
          !Number.isInteger(dots(f, n)) ||
          dots(f, n) > (pattern?.length ?? 0) ||
          dots(f, n) < (names === attributes ? 1 : 0),
      )
    )
      errors.push(title);
  }
  const clan = String(f[key("Clan")]);
  const available = Object.hasOwn(clans, clan) ? clans[clan] : [];
  const chosen = disciplines.filter((n) => dots(f, n) !== 0);
  if (
    chosen.some((n) => !available.includes(n)) ||
    chosen
      .map((n) => dots(f, n))
      .sort()
      .join(",") !== "1,2"
  )
    errors.push("Disciplines");
  return errors;
}
export type Test =
  | { kind: "rouse" }
  | {
      kind: "pool";
      first: string;
      second: string;
      modifier: number;
      difficulty: number;
    };
function integer(n: unknown, min: number, max: number) {
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max)
    throw Error("Expected a whole number from " + min + " to " + max);
  return n;
}
export function pool(f: Fields, t: Extract<Test, { kind: "pool" }>) {
  const allowed = [...attributes, ...skills, ...disciplines];
  if (
    !attributes.includes(t.first) ||
    (t.second && (!allowed.includes(t.second) || t.first === t.second)) ||
    typeof t.second !== "string"
  )
    throw Error("Choose distinct traits");
  const score = (name: string) => integer(f[key(name)], 0, 5);
  const count =
    score(t.first) +
    (t.second ? score(t.second) : 0) +
    integer(t.modifier, -20, 20);
  if (count < 1) throw Error("Pool needs at least one die");
  return {
    count,
    hunger: Math.min(count, integer(f[key("Hunger")], 0, 5)),
    difficulty: integer(t.difficulty, 1, 30),
  };
}
// Hunger dice occupy the last slots and keep their identity in the chat record.
export function resolve(values: number[], hunger: number, difficulty: number) {
  const red = values.slice(values.length - hunger);
  const pairs = Math.floor(values.filter((v) => v === 10).length / 2);
  const total = values.filter((v) => v >= 6).length + 2 * pairs;
  const outcome =
    total < difficulty
      ? red.includes(1)
        ? "Bestial failure"
        : "Failure"
      : pairs
        ? red.includes(10)
          ? "Messy critical"
          : "Critical win"
        : "Success";
  return { total, outcome };
}
export function testV5(data: Page, t: Test, random = Math.random) {
  if (data.typeId !== vampire) throw Error("Choose a vampire");
  const f = data.properties;
  if (t.kind === "rouse") {
    const n = integer(f[key("Hunger")], 0, 5);
    if (n === 5)
      throw Error("At Hunger 5, resolve forced checks with the Storyteller");
    const r = roll("1d10", random);
    const success = r.total >= 6;
    if (!success) f[key("Hunger")] = n + 1;
    return {
      caption:
        "Rouse check · " + (success ? "Success" : "Hunger rises to " + (n + 1)),
      roll: { ...r, total: Number(success) },
      hungerDice: 0,
      changed: !success,
    };
  }
  if (t.kind !== "pool") throw Error("Unknown V5 test");
  const { count, hunger, difficulty } = pool(f, t);
  const r = roll(count + "d10", random);
  const { total, outcome } = resolve(r.values, hunger, difficulty);
  return {
    caption:
      [t.first, t.second].filter(Boolean).join(" + ") +
      (t.modifier
        ? " (" + (t.modifier > 0 ? "+" : "") + t.modifier + ")"
        : "") +
      " · Difficulty " +
      difficulty +
      " · " +
      outcome,
    roll: { ...r, total },
    hungerDice: hunger,
    changed: false,
  };
}

// Preserve the player's ranking. Break ties in sheet order.
export function distribute(f: Fields, names: string[], pattern: number[]) {
  const ratings = pattern
    .flatMap((count, i) => Array<number>(count).fill(i + 1))
    .reverse();
  const ranked = [...names].sort((a, b) => dots(f, b) - dots(f, a));
  return Object.fromEntries(ranked.map((n, i) => [key(n), ratings[i] ?? 0]));
}
