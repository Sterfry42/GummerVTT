import { block, type Doc, type Page } from "./registry.ts";
import { table, words } from "../sections.ts";
import { slots, skills } from "./pc.ts";
import type { progression } from "./components.ts";

// Each digit is the maximum at one spell level, starting at level one.
const full = [
  "",
  "2",
  "3",
  "42",
  "43",
  "432",
  "433",
  "4331",
  "4332",
  "43331",
  "43332",
  "433321",
  "433321",
  "4333211",
  "4333211",
  "43332111",
  "43332111",
  "433321111",
  "433331111",
  "433332111",
  "433332211",
];
export function capacities(progression: string, level: number) {
  let track = "";
  if (progression === "pact" && level > 0) {
    track =
      "0".repeat(Math.min(4, Math.floor((level - 1) / 2))) +
      (level >= 17 ? 4 : level >= 11 ? 3 : level >= 2 ? 2 : 1);
  } else if (progression === "full" || progression === "half")
    track = full[progression === "half" ? Math.ceil(level / 2) : level] ?? "";
  return Array.from({ length: 9 }, (_, i) => Number(track[i] ?? 0));
}
export function applySlots(p: Page, next: number[]) {
  const pool = slots(p);
  // mutate pairs in place so the tracker retains its notes
  pool.counts.forEach(([left, max], i) => {
    const cap = next[i] ?? 0;
    pool.counts[i] = [Math.max(0, cap - (max - left)), cap];
  });
  pool.store();
}

export type Picks = Record<string, string[]>;
type Rules = ReturnType<typeof progression>;
export function skillChoices(rules: Rules) {
  const names = Object.values(skills).flat();
  return rules.choices
    .filter((c) => c.options.some((v) => names.includes(v) || v === "skills:*"))
    .map((c) => ({
      ...c,
      id: c.source + " · " + c.name,
      options: c.options.includes("skills:*")
        ? names
        : c.options.filter((v) => names.includes(v)),
    }))
    .sort(
      (a, b) => Number(a.mode === "expertise") - Number(b.mode === "expertise"),
    );
}
export function skillPlan(rules: Rules, picks: Picks, manual: Set<string>) {
  const known = new Set([...manual, ...rules.training.keys()]);
  const expert = new Set<string>();
  return skillChoices(rules).map((c) => {
    const expertise = c.mode === "expertise";
    const eligible = c.options.filter((name) =>
      expertise
        ? known.has(name.toLowerCase()) && !expert.has(name)
        : !known.has(name.toLowerCase()),
    );
    const selected = picks[c.id] ?? [];
    const valid = selected
      .filter((name) => eligible.includes(name))
      .slice(0, c.count);
    for (const name of valid)
      if (expertise) expert.add(name);
      else known.add(name.toLowerCase());
    return { ...c, eligible, valid, selected };
  });
}
export function readPicks(doc: Doc) {
  const picks: Picks = Object.create(null);
  for (const row of table(doc, "Training selections")?.content?.slice(1) ??
    []) {
    const [source, choice] = (row.content ?? []).map(words);
    if (source && choice) (picks[source] ??= []).push(choice);
  }
  return picks;
}
export function writePicks(doc: Doc, picks: Picks) {
  const rows = Object.entries(picks).flatMap(([source, list]) =>
    list.map((name) => [source, name]),
  );
  let t = table(doc, "Training selections");
  if (!t && !rows.length) return;
  if (!t) {
    t = block("table");
    doc.content!.push(
      block("heading", "Training selections", {
        level: 2,
        tableId: t.attrs!.id,
      }),
      t,
    );
  }
  t.content = [["Source", "Skill"], ...rows].map((row, i) =>
    block(
      "tableRow",
      "",
      {},
      row.map((v) =>
        block(i ? "tableCell" : "tableHeader", "", {}, [block("paragraph", v)]),
      ),
    ),
  );
}
