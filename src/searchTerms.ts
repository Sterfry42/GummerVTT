import { packages } from "./packages/registry.ts";
import type { Workspace } from "./storage.ts";

const common = [
  ["str", "strength"],
  ["dex", "dexterity"],
  ["con", "constitution"],
  ["int", "intelligence"],
  ["wis", "wisdom"],
  ["cha", "charisma"],
  ["hp", "hit points", "hit point", "health"],
  ["save", "saving throw"],
  ["saves", "saving throws"],
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Compile once per query. Keep literal substring matching, but expand only
// complete terms so, for example, "structure" never becomes "strengthucture".
export function searchIndex(query: string, w?: Pick<Workspace, "enabled">) {
  const q = query.trim().toLowerCase();
  const groups = [...common];
  if (w)
    for (const p of packages.values())
      if (p.searchAliases && w.enabled(p.id)) groups.push(...p.searchAliases);
  const terms = new Map<string, Set<string>>();
  for (const group of groups) {
    const names = group.map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (const name of names) {
      const aliases = terms.get(name) ?? new Set<string>();
      for (const alias of names) aliases.add(alias);
      terms.set(name, aliases);
    }
  }
  const keys = [...terms.keys()].sort((a, b) => b.length - a.length);
  const matcher = new RegExp(
    "\\b(?:" + keys.map(escape).join("|") + ")\\b",
    "g",
  );
  let pattern = "",
    end = 0;
  for (const m of q.matchAll(matcher)) {
    pattern +=
      escape(q.slice(end, m.index)) +
      "\\b(?:" +
      [...terms.get(m[0])!].map(escape).join("|") +
      ")\\b";
    end = m.index! + m[0].length;
  }
  const aliases = end ? new RegExp(pattern + escape(q.slice(end))) : undefined;
  return (value: string) => {
    const text = value.toLowerCase(),
      literal = text.indexOf(q);
    return literal >= 0 || !aliases ? literal : text.search(aliases);
  };
}
