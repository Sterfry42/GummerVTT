import type { Field } from "../catalog.ts";
import type { Page } from "./registry.ts";

export type Sheet = {
  group: string;
  fields: (Field & { initial?: unknown })[];
  placeable?: boolean;
  reusable?: boolean;
  inventory?: string;
  health?: [string, string];
  notes?: boolean;
  // An installed package can replace the whole presentation, including the editor.
  render?: (host: HTMLElement, page: Page, save: () => void) => void;
};

const field = (
  id: string,
  name: string,
  kind: Field["kind"],
  initial: unknown = null,
) => ({ id, name, kind, initial, options: [] });
const description = field("standard.description", "Description", "text", "");
export const character = (
  group: string,
  notes = false,
  reusable = false,
): Sheet => ({
  group,
  notes,
  reusable,
  placeable: true,
  health: ["standard.hp", "standard.max"],
  inventory: "standard.inventory",
  fields: [
    field("standard.hp", "Health", "number", 10),
    field("standard.max", "Max health", "number", 10),
    field("standard.temp", "Temporary HP", "number", 0),
    field("standard.conditions", "Conditions", "text", ""),
    description,
    {
      ...field("standard.inventory", "Inventory", "relation", []),
      counted: true,
    },
  ],
});
export const item: Sheet = {
  group: "Items",
  fields: [
    description,
    field("standard.weight", "Weight", "number"),
    field("standard.value", "Value", "number"),
  ],
};
