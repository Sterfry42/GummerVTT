import { test } from "node:test";
import assert from "node:assert/strict";
import { getSchema, Node, Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { Workspace } from "../src/storage.ts";
import { packages } from "../src/packages/registry.ts";
import { table, section, readSheet } from "../src/sections.ts";
test("the document schema round-trips a template and retains table IDs", () => {
  const w = new Workspace();
  const p = w.create("core.pc", "Steven", null);
  const doc = w.docs.get(p.id);
  const schema = getSchema([
    StarterKit,
    TableKit,
    Image,
    Node.create({
      name: "inventory",
      group: "block",
      atom: true,
      addAttributes: () => ({ rows: { default: [] } }),
    }),
    Node.create({
      name: "databaseView",
      group: "block",
      atom: true,
      addAttributes: () => ({
        objectId: { default: "" },
        viewId: { default: null },
      }),
    }),
    Extension.create({
      name: "meta",
      addGlobalAttributes: () => [
        {
          types: [...packages.values()].flatMap((p) => p.blocks),
          attributes: { id: { default: null }, tableId: { default: null } },
        },
      ],
    }),
  ]);
  const parsed = schema.nodeFromJSON(doc);
  parsed.check();
  const result = parsed.toJSON();
  w.docs.set(p.id, result);
  assert.equal(
    table(result, "State").attrs.id,
    section(result, "State").heading.attrs.tableId,
  );
  assert.equal(readSheet(w, p).properties["standard.hp"], 10);
});
