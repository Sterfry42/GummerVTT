import type { Record5 } from "./revised.ts";
// Foundry uses the same document kind for selectable feats and granted features.
export function category(r: Record5) {
  const pack = r.id.split(".")[0];
  if (r.kind === "feat")
    return /^classes\d*$/.test(pack)
      ? "Class feature"
      : /^origins\d*$/.test(pack)
        ? "Origin feature"
        : "Feat";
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
