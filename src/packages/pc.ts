import { key, modifier, proficiency } from "./fiveMath.ts";
import type { Page } from "./registry.ts";

export const skills: Record<string, string[]> = {
  str: ["Athletics"],
  dex: ["Acrobatics", "Sleight of Hand", "Stealth"],
  int: ["Arcana", "History", "Investigation", "Nature", "Religion"],
  wis: ["Animal Handling", "Insight", "Medicine", "Perception", "Survival"],
  cha: ["Deception", "Intimidation", "Performance", "Persuasion"],
};
// Derived training never gets written back into the player's manual list.
export const grantedTraining = new WeakMap<Page, Map<string, Set<string>>>();
export const manualTraining = (p: Page, group: string) =>
  new Set(
    String(p.properties[key(group)] ?? "")
      .toLowerCase()
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
export function trained(p: Page, group: string) {
  const list = manualTraining(p, group);
  for (const name of grantedTraining.get(p)?.keys() ?? []) {
    if (group === "saves" && name.startsWith("saves:")) list.add(name.slice(6));
    if (group === "skills" && !name.includes(":")) list.add(name);
  }
  return list;
}
export function bonus(p: Page, ability: string, skill?: string) {
  const prof =
    skill &&
    trained(p, skill === "save" ? "saves" : "skills").has(
      skill === "save" ? ability : skill.toLowerCase(),
    );
  return (
    modifier(Number(p.properties[key(ability)])) +
    (prof
      ? proficiency(Number(p.properties[key("level")])) *
        (grantedTraining.get(p)?.has("expertise:" + skill?.toLowerCase())
          ? 2
          : 1)
      : 0)
  );
}
export function healthChange(p: Page, amount: number) {
  const a = p.properties;
  const hp = Number(a[key("hp")]),
    temp = Number(a["standard.temp"]),
    max = Number(a[key("max")]);
  if (![hp, temp, max, amount].every(Number.isFinite)) return;
  const absorb = amount < 0 ? Math.min(Math.max(0, temp), -amount) : 0;
  a["standard.temp"] = temp - absorb;
  a[key("hp")] = Math.max(
    0,
    amount > 0
      ? Math.max(hp, Math.min(max, hp + amount))
      : hp + amount + absorb,
  );
  if (hp === 0 && Number(a[key("hp")]) > 0)
    a[key("success")] = a[key("failure")] = 0;
}
// Keep any pre-existing freeform slot notes above the tracker.
const marker = "[5e slots] ";
export function slots(p: Page) {
  const lines = String(p.properties[key("slots")] ?? "").split("\n");
  const last = lines.at(-1) ?? "";
  const encoded = last.startsWith(marker) ? last.slice(marker.length) : "";
  const valid = /^\d+\/\d+(,\d+\/\d+){8}$/.test(encoded);
  if (valid) lines.pop();
  const counts = (valid ? encoded.split(",") : Array(9).fill("0/0")).map(
    (s: string) => s.split("/").map(Number),
  );
  return {
    counts,
    store() {
      p.properties[key("slots")] = [
        ...lines.filter((s, i) => i || s),
        marker + counts.map((pair) => pair.join("/")).join(","),
      ].join("\n");
    },
  };
}

// Defaults apply once. A level change should never undo manual proficiency edits.
export const startingSaves: Record<string, string> = {
  Barbarian: "str, con",
  Bard: "dex, cha",
  Cleric: "wis, cha",
  Druid: "int, wis",
  Fighter: "str, con",
  Monk: "str, dex",
  Paladin: "wis, cha",
  Ranger: "str, dex",
  Rogue: "dex, int",
  Sorcerer: "con, cha",
  Warlock: "wis, cha",
  Wizard: "int, wis",
};
