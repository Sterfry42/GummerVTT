import { searchIndex } from "./searchTerms.ts";
import { executable, leaves, searchText } from "./commands.ts";
import { creationTypes, search } from "./catalog.ts";
import { sheetFor } from "./entities.ts";
import { definition, type Page } from "./packages/registry.ts";
import type { Workspace } from "./storage.ts";
import { parseDice } from "./dice.ts";

export type Command = import("./commands.ts").Action;
export function matchesFor(w: Workspace, term: string, entitiesOnly: boolean) {
  const q = term.toLowerCase().trim();
  const find = searchIndex(q, w);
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
            : find(type) >= 0 || find(title) >= 0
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
      id: "create." + id,
      label: "Create New " + t.label,
      keywords: ["new", t.label],
      run: () => create(id),
    })),
    ...(canRoll
      ? [
          {
            id: "dice.roll",
            label: "Roll dice",
            aliases: ["throw"],
            hint: "Try 3d20 or Roll 2d6 + 3",
            run: () => roll(),
          },
        ]
      : []),
    ...extra,
  ];
  return result.concat(rankCommands(all, term, w));
}
export function rankCommands(actions: Command[], term: string, w?: Workspace) {
  const query = term.toLowerCase().trim();
  const words = query.split(/\s+/);
  const whole = searchIndex(query, w);
  const match = words.map((word) => searchIndex(word, w));
  const seen = new Set<string>();
  const hits = leaves(actions).flatMap((cmd) => {
    const label = cmd.label.toLowerCase();
    const text = searchText(cmd);
    const enabled = executable(cmd);
    if (!enabled && !cmd.disabled) return [];
    if (!query && (cmd.warning || !enabled)) return [];
    if (whole(text) < 0 && !match.every((find) => find(text) >= 0)) return [];
    const score =
      !query || label === query
        ? 0
        : label.startsWith(query)
          ? 1
          : label.includes(query)
            ? 2
            : words.every((word) => label.includes(word))
              ? 3
              : words.every((word) => text.includes(word))
                ? 4
                : 5;
    return [{ cmd, score, enabled }];
  });
  return hits
    .filter(({ cmd }) => {
      if (!cmd.id) return true;
      const key = JSON.stringify([cmd.id, cmd.token?.id, cmd.page?.id]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        a.score - b.score ||
        Number(b.enabled) - Number(a.enabled) ||
        (a.cmd.rank ?? 4) - (b.cmd.rank ?? 4) ||
        (b.cmd.priority ?? 0) - (a.cmd.priority ?? 0),
    )
    .map(({ cmd }) => cmd);
}
