import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultType, entryDefaults, newView } from "../src/catalog.ts";
import { Workspace } from "../src/storage.ts";
import { components } from "../src/packages/components.ts";
import { pkg } from "../src/packages/revised.ts";

test("a view's type wins over a conflicting default and respects enabled packages", () => {
  const w = new Workspace();
  const db = { database: { defaultType: "core.pc" } };
  const view = newView();
  view.rules.push({ key: "type", op: "eq", value: "core.item" });
  assert.equal(defaultType(w, db, view), "five.item");
  view.rules = [];
  view.collection = "inventory";
  assert.equal(defaultType(w, db, view), "five.item");
  w.layout.disabled = { "": [pkg] };
  assert.equal(defaultType(w, db, view), "core.item");
  assert.equal(defaultType(w, db), "core.pc");
});

test("only applicable local flags are seeded by a collection view", () => {
  const db = components();
  const view = db.views.find((v) => v.id === "prepared");
  view.rules.push({ key: "shared.flag", op: "eq", value: "true" });
  assert.deepEqual(entryDefaults(db, view, "five.spell"), {
    "local.prepared": true,
  });
  assert.deepEqual(entryDefaults(db, view, "five.item"), {});
  assert.deepEqual(entryDefaults(db, db.views[0], "five.spell"), {});
  assert.equal(db.entries.length, 0);
});
