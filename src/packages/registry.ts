import { standardActions } from "../standardActions.ts";
import { parents } from "./policy.ts";
import { character, item, type Sheet } from "./sheets.ts";
import { type JSONContent } from "@tiptap/core";
export type Ref = { objectId: string; blockId?: string };
export type Fields = Record<string, unknown>;
export interface Identity {
  id: string;
  title: string;
  typeId: string;
  properties: Fields;
  semanticKey?: string;
}
export interface Page extends Identity {
  parentId: string | null;
  boardOnly?: boolean;
  database?: import("../catalog.ts").Database;
  // Stable keys identify owned Collections independently of their view titles.
  collections?: Record<string, import("../catalog.ts").Database>;
  documentVersion?: number;
  templateUnlocked?: boolean;
  cover?: string;
  tokenStyle?: { art?: string; size?: number; color?: string };
  quantities?: Record<string, Record<string, number>>;
  boardId?: string;
  createdBy: string;
  updatedBy: string;
  createdAt: number;
  updatedAt: number;
  revision: number;
}
export type Doc = JSONContent;
export type View = "document" | "board" | "database";
export type InstanceDefinition = {
  title: string;
  description: string;
  fields: {
    id: string;
    label: string;
    kind: "text" | "number" | "check" | "rolls";
  }[];
  defaults: Fields;
};
export type PageType = {
  packageOnly?: boolean;
  instanceDefinitions?: ReadonlyMap<string, InstanceDefinition>;
  composition?: {
    initialize: (
      w: import("../storage.ts").Workspace,
      p: Page,
      legacy: boolean,
    ) => void;
    project: (w: import("../storage.ts").Workspace, data: Page) => void;
    derived: Record<string, string>;
    calculations: (
      data: Page,
    ) => Record<string, import("../membership.ts").Calculation> | undefined;
  };
  parentTypeId?: string;
  replaces?: string;
  legacy?: boolean;
  packageId?: string;
  sheet?: Sheet;
  label: string;
  icon: string;
  defaultView: View;
  expected: string[];
  suggested: string[];
};
interface Package {
  searchAliases?: string[][];
  misses?: (verdict?: string) => boolean;
  actions?: import("../actions.ts").Provider;
  verdict?: (
    lines: import("../actions.ts").ResultLine[],
    token: import("../model.ts").Token,
    ctx: import("../actions.ts").Context,
  ) => string | undefined;
  dice?: { sides: number; label?: string; shape?: 4 | 6 | 8 | 10 | 12 | 20 }[];
  commands?: import("../commands.ts").Provider;
  name?: string;
  id: string;
  version: string;
  types: Record<string, PageType>;
  blocks: string[];
  views: View[];
  tokenProperties?: string[];
  presentations?: Record<string, Sheet>;
}
export const types = new Map<string, PageType>();
export const packages = new Map<string, Package>();
export function register(pkg: Package) {
  if (packages.has(pkg.id)) throw Error("Duplicate package");
  for (const [key, type] of Object.entries(pkg.types)) {
    if (types.has(key)) throw Error("Duplicate type");
    if (type.parentTypeId) parents.set(key, type.parentTypeId);
    types.set(key, { ...type, packageId: pkg.id });
  }
  for (const [id, sheet] of Object.entries(pkg.presentations ?? {})) {
    const type = types.get(id);
    if (!type) throw Error("Unknown sheet type " + id);
    type.sheet = sheet;
  }
  packages.set(pkg.id, pkg);
}
function note(label: string, icon: string, suggested: string[] = []): PageType {
  return { label, icon, defaultView: "document", expected: [], suggested };
}
function reference(
  label: string,
  group: string,
  icon: string,
  sections: string[],
): PageType {
  return { ...note(label, icon, sections), sheet: { group, fields: [] } };
}
register({
  id: "gummer.standard",
  actions: standardActions,
  name: "Standard notebook",
  version: "1",
  views: ["document", "database"],
  types: {
    "core.page": note("Page", "file-text"),
    "core.pc": {
      ...note("Player Character", "user"),
      sheet: character("Player Characters", true),
    },
    "core.npc": { ...note("NPC", "user"), sheet: character("NPCs") },
    "core.generic": {
      ...note("Generic NPC", "users"),
      sheet: character("Generic NPCs", false, true),
    },
    "core.item": { ...note("Item", "package"), sheet: item },
    "core.database": {
      ...note("Database", "database"),
      defaultView: "database",
    },
    "core.location": reference("Location", "Locations", "map", [
      "Description",
      "Characters",
      "Points of Interest",
    ]),
    "core.faction": reference("Faction", "Factions", "users", [
      "Description",
      "Members",
      "Relationships",
    ]),
    "core.ability": { ...note("Ability", "zap", []), packageOnly: true },
    "core.rule": {
      ...reference("Rule", "Rules", "book-open", [
        "Description",
        "Examples",
        "Related Rules",
      ]),
      packageOnly: true,
    },
    "core.campaign": note("Campaign", "book-open"),
    "core.session": note("Session", "notebook-pen", [
      "Recap",
      "Notes",
      "Next Session",
    ]),
  },
  blocks: [
    "paragraph",
    "heading",
    "bulletList",
    "orderedList",
    "listItem",
    "horizontalRule",
    "blockquote",
    "codeBlock",
    "taskList",
    "taskItem",
    "table",
    "tableRow",
    "tableCell",
    "tableHeader",
    "details",
    "detailsContent",
    "detailsSummary",
    "callout",
    "gmSection",
    "image",
    "pageLink",
    "inventory",
    "statistics",
    "subpages",
    "contentsList",
    "databaseView",
    "unknownBlock",
  ],
});
register({
  id: "gummer.tabletop",
  name: "Tabletop",
  version: "1",
  views: ["board"],
  types: {
    "table.scene": {
      ...note("Scene", "map"),
      defaultView: "board",
      expected: ["board"],
    },
  },
  blocks: ["board"],
  tokenProperties: ["status"],
});
export const uid = () => crypto.randomUUID();
export const definition = (page: Page) =>
  types.get(page.typeId) ?? types.get("core.page")!;
export function block(
  type: string,
  text = "",
  attrs: Fields = {},
  children?: Doc[],
): Doc {
  return {
    type,
    attrs: { id: uid(), title: type, ...attrs },
    content: children ?? (text ? [{ type: "text", text }] : []),
  };
}
export function template(page: Page): Doc {
  const content: Doc[] = [];
  if (page.boardId)
    content.push(
      block("heading", "Board", { level: 2 }),
      block("board", "", { boardId: page.boardId, title: page.title }),
      block("heading", "Notes", { level: 2 }),
    );
  for (const title of definition(page).suggested)
    content.push(block("heading", title, { level: 2 }), block("paragraph"));
  if (content.at(-1)?.type !== "paragraph") content.push(block("paragraph"));
  return { type: "doc", content };
}
export function walk(doc: Doc, fn: (node: Doc) => void) {
  fn(doc);
  for (const node of doc.content ?? []) walk(node, fn);
}
export function descendants(pages: Page[], root: string): Page[] {
  const children = new Map<string, string[]>();
  for (const p of pages)
    if (p.parentId) {
      const siblings = children.get(p.parentId);
      if (siblings) siblings.push(p.id);
      else children.set(p.parentId, [p.id]);
    }
  const found = new Set([root]);
  for (const id of found)
    for (const child of children.get(id) ?? []) found.add(child);
  return pages.filter((p) => found.has(p.id));
}
// Copy owned IDs together, but leave targets outside the copied subtree alone.
export function clonePages(pages: Page[], docs: Map<string, Doc>) {
  const keys = new Map<string, string>();
  for (const page of pages) {
    keys.set(page.id, uid());
    if (page.boardId) keys.set(page.boardId, uid());
    walk(docs.get(page.id)!, (n) => {
      if (n.attrs?.id) keys.set(n.attrs.id, uid());
    });
  }
  const remap = (key: string) => keys.get(key) ?? key;
  return pages.map((page) => {
    const doc = structuredClone(docs.get(page.id)!);
    walk(doc, (n) => {
      if (n.type === "statistics") {
        for (const s of n.attrs?.sources ?? []) {
          s.page = remap(s.page);
          if (s.block) s.block = remap(s.block);
        }
      } else if (n.type === "inventory")
        for (const row of n.attrs?.rows ?? []) row.id = remap(row.id);
      if (n.attrs)
        for (const key of ["id", "boardId", "objectId", "blockId", "tableId"])
          if (n.attrs[key]) n.attrs[key] = remap(n.attrs[key]);
    });
    return {
      original: page,
      page: {
        ...structuredClone(page),
        id: remap(page.id),
        parentId: page.parentId && remap(page.parentId),
        boardId: page.boardId && remap(page.boardId),
      },
      doc,
      remap,
    };
  });
}
