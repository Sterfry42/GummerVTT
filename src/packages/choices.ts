import type { Record5 } from "./revised.ts";
// Foundry uses the same document kind for selectable feats and granted features.
export function category(r: Record5) {
  const pack = r.id.split(".")[0];
  if (r.kind === "feat")
    return /^classes\d*$/.test(pack)
      ? "Class feature"
      : /^origins\d*$/.test(pack)
        ? "Origin feature"
        : featCategory(r);
  if (r.kind === "spell")
    return Number(r.fields.level) ? "Level " + r.fields.level : "Cantrip";
  if (
    r.kind === "weapon" &&
    (r.group === "Character Options" || /\.\w*unarmedstrike$/i.test(r.id))
  )
    return "Intrinsic attack";
  return r.kind[0].toUpperCase() + r.kind.slice(1);
}
export function selectable(r: Record5) {
  return !["Intrinsic attack", "Class feature", "Origin feature"].includes(
    category(r),
  );
}

// Missing parent records in the revised pack still have individual feature records.
export const lineages: Record<string, string[]> = {
  "origins24.phbspElf00000000": [
    "origins24.phbsptDrowElfLin",
    "origins24.phbsptHighElfLin",
    "origins24.phbsptWoodElfLin",
  ],
  "origins24.phbspGnome000000": [
    "origins24.phbsptForestGnom",
    "origins24.phbsptRockGnomeL",
  ],
};
export const lineageIds = new Set(Object.values(lineages).flat());
export function featCategory(r: Record5) {
  if (r.id.startsWith("feats24.phbBoon")) return "Epic Boon";
  if (r.id.startsWith("feats24.phbfst")) return "Fighting Style";
  if (/^feats24\.phbft(AbilityScor|Grappler)/.test(r.id)) return "General";
  return r.id.startsWith("feats24.") ? "Origin" : "Feat";
}
export function featAvailable(r: Record5, level: number, style: boolean) {
  switch (featCategory(r)) {
    case "Epic Boon":
      return level >= 19;
    case "Fighting Style":
      return style;
    case "General":
      return level >= 4;
    default:
      return true;
  }
}
export function spellPicks(
  klass: Record5 | undefined,
  level: number,
  previous: number,
  existing: number,
) {
  const first =
    Number(klass?.fields.initialSpells) ||
    (klass?.fields.identifier === "wizard" ? 6 : 0);
  if (!first) return undefined;
  const step = Number(klass?.fields.spellsPerLevel ?? 2);
  return Math.max(
    first + step * (level - 1),
    existing + step * Math.max(0, level - Math.max(previous, 1)),
  );
}
