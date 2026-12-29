import type { Field } from "../catalog.ts";
import type { Page } from "./registry.ts";

export type Sheet = {
  group: string;
  notecard?: (data: Page) => {
    order?: string[];
    values?: Record<string, string>;
    extra?: import("../notecards.ts").Detail[];
  };
  document?: boolean;
  ruleSections?: string[];
  fields: (Field & { initial?: unknown; section?: string })[];
  placeable?: boolean;
  reusable?: boolean;
  inventory?: string;
  health?: [string, string];
  adjustHealth?: (page: Page, amount: number) => void;
  notes?: boolean;
  // An installed package can replace the whole presentation, including the editor.
  open?: (
    w: import("../storage.ts").Workspace,
    page: Page,
    refresh: () => void,
    token?: import("../model.ts").Token,
  ) => void;
  render?: (host: HTMLElement, page: Page, save: () => void) => void;
};

const field = (
  id: string,
  name: string,
  kind: Field["kind"],
  initial: unknown = null,
  section?: string,
) => ({ id, name, kind, initial, section, options: [] });
const description = field("standard.description", "Description", "text", "");
export const character = (
  group: string,
  notes = false,
  reusable = false,
): Sheet => ({
  group,
  document: true,
  notes,
  reusable,
  placeable: true,
  health: ["standard.hp", "standard.max"],
  inventory: "standard.inventory",
  fields: [
    field("standard.str", "Strength", "number", 10, "Attributes"),
    field("standard.dex", "Dexterity", "number", 10, "Attributes"),
    field("standard.int", "Intelligence", "number", 10, "Attributes"),
    field("standard.hp", "Current Health", "number", 10, "State"),
    field("standard.max", "Max Health", "number", 10, "State"),
    field("standard.temp", "Temporary HP", "number", 0, "State"),
    field("standard.ac", "AC", "number", 10, "State"),
    field("standard.conditions", "Conditions", "text", "", "State"),
    description,
    {
      ...field("standard.inventory", "Inventory", "relation", []),
      counted: true,
    },
  ],
});
export const item: Sheet = {
  group: "Items",
  document: true,
  fields: [
    description,
    field("standard.weight", "Weight", "number", null, "Details"),
    field("standard.value", "Value", "number", null, "Details"),
  ],
};
