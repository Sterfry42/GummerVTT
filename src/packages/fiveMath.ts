export const abilities = ["str", "dex", "con", "int", "wis", "cha"];
export const key = (k: string) =>
  ["str", "int", "dex", "hp", "max", "ac", "weight", "description"].includes(k)
    ? "standard." + k
    : "five." + k;
export const proficiency = (level: number) =>
  2 + Math.floor((Math.max(1, Math.min(20, level)) - 1) / 4);
export const modifier = (score: number) => Math.floor((score - 10) / 2);
export const spellAbility: Record<string, string> = {
  cleric: "wis",
  druid: "wis",
  ranger: "wis",
  bard: "cha",
  paladin: "cha",
  sorcerer: "cha",
  warlock: "cha",
  wizard: "int",
};
