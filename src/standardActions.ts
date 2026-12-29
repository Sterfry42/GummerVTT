import type { Provider } from "./actions.ts";
import { rowsOf } from "./sections.ts";
// The standard notebook has no attack or spell rules. Its inventory entries
// can still be declared against a target and resolved at the table.
export const standardActions: Provider = ({ actor, read }) => {
  if (!["core.pc", "core.npc", "core.generic"].includes(actor.typeId))
    return [];
  return rowsOf(actor).flatMap((row) => {
    const item = read(row.id);
    if (!item) return [];
    const description = String(
      item.properties["standard.description"] || item.title,
    );
    return [
      {
        id: "item:" + row.id,
        name: item.title,
        description,
        group: "Items",
        intent: "use" as const,
        target: "optional" as const,
        warning: "Manual resolution",
        detail: row.equipped ? "Equipped" : "Inventory",
        plan: () => ({ steps: [], note: description }),
      },
    ];
  });
};
