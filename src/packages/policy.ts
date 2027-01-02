// Shared by the headless host and the browser. Package code and UI are not
// required to resolve built-in ancestry on the server.
export const legacyItems = [
  "equipment",
  "weapon",
  "loot",
  "tool",
  "consumable",
];
export const parents = new Map<string, string>([
  ["vtm.pc", "core.pc"],
  ["vtm.rule", "core.rule"],
  ["five.pc", "core.pc"],
  ["five.npc", "core.generic"],
  ["five.ability", "core.ability"],
  ["five.rule", "core.rule"],
  ["five.item", "core.item"],
  ...legacyItems.map((k): [string, string] => ["five." + k, "five.item"]),
]);
export function isType(type: string, base: string) {
  const seen = new Set<string>();
  while (type && !seen.has(type)) {
    if (type === base) return true;
    seen.add(type);
    type = parents.get(type) ?? "";
  }
  return false;
}
export function personalType(type: string) {
  return (
    ["core.page", "core.database"].includes(type) || isType(type, "core.item")
  );
}

export const groups = {
  features: "Character Features",
  inventory: "Inventory",
  spells: "Spellbook",
};
export type Group = keyof typeof groups;
export function groupFor(type: string): Group {
  return isType(type, "core.item")
    ? "inventory"
    : isType(type, "five.spell")
      ? "spells"
      : "features";
}
