import { creationTypes, search } from "./catalog.ts";
import { sheetFor } from "./entities.ts";
import { definition, type Page } from "./packages/registry.ts";
import type { Workspace } from "./storage.ts";
import { parseDice } from "./dice.ts";

export type Command = { label: string; run: () => void; hint?: string };
export function matchesFor(w: Workspace, term: string, entitiesOnly: boolean) {
  const q = term.toLowerCase().trim();
  const pages = new Map<
    Page,
    { page: Page; hint: string; rank: number; blockId?: string }
  >();
  for (const page of w.list) {
    if (entitiesOnly && !sheetFor(w, page.typeId)) continue;
    const title = page.title.toLowerCase();
    const type = definition(page).label;
    const rank =
      title === q
        ? 0
        : title.startsWith(q)
          ? 1
          : title.includes(q)
            ? 2
            : type.toLowerCase().includes(q)
              ? 3
              : 4;
    if (rank < 4) pages.set(page, { page, hint: type, rank });
  }
  if (q)
    for (const hit of search(w, q)) {
      const page = hit.page;
      if (pages.has(page) || (entitiesOnly && !sheetFor(w, page.typeId)))
        continue;
      pages.set(page, {
        page,
        hint: definition(page).label + " · " + hit.context,
        rank: 4,
        blockId: hit.blockId,
      });
    }
  return [...pages.values()].sort(
    (a, b) => a.rank - b.rank || a.page.title.localeCompare(b.page.title),
  );
}
export function commandsFor(
  w: Workspace,
  query: string,
  create: (id: string) => void,
  roll: (expr?: string) => void,
  extra: Command[] = [],
): Command[] {
  const term = query.trim();
  const canRoll = !w.preview && (w.referee || !!w.activePC);
  const expression = term.replace(/^roll\s+/i, "");
  const result: Command[] = [];
  if (canRoll && /^(?:roll\s+)?\d*d\d/i.test(term)) {
    try {
      const { label } = parseDice(expression);
      result.push({ label: "Roll " + label, run: () => roll(expression) });
    } catch (error) {
      result.push({
        label: "Check dice expression",
        hint: (error as Error).message,
        run: () => roll(expression),
      });
    }
  }
  const all: Command[] = [
    ...creationTypes(w).map(([id, t]) => ({
      label: "Create New " + t.label,
      run: () => create(id),
    })),
    ...(canRoll
      ? [
          {
            label: "Roll dice",
            hint: "Try 3d20 or Roll 2d6 + 3",
            run: () => roll(),
          },
        ]
      : []),
    ...extra,
  ];
  const words = term.toLowerCase().split(/\s+/);
  const score = (cmd: Command) => {
    const name = cmd.label.toLowerCase();
    const target = name.replace(/^create new /, "");
    if (target === term.toLowerCase()) return 0;
    if (name.startsWith(words[0]) || target.startsWith(words[0])) return 1;
    return 2;
  };
  return result.concat(
    all
      .filter((c) =>
        words.every((word) => c.label.toLowerCase().includes(word)),
      )
      .sort((a, b) => score(a) - score(b)),
  );
}
