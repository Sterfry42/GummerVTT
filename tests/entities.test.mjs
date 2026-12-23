import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace } from "../src/storage.ts";
import { Board, parseBoard } from "../src/model.ts";
import { register, definition } from "../src/packages/registry.ts";
import {
  place,
  adjustItem,
  sheetData,
  promote,
  sheetFor,
  bind,
  saveInstance,
} from "../src/entities.ts";
const point = { x: 0, y: 0 };
const open = async () => {
  const w = new Workspace();
  await w.open();
  return w;
};
async function setup() {
  globalThis.indexedDB = new IDBFactory();
  const w = await open(),
    scene = w.active,
    board = new Board(w.boards.get(scene.boardId));
  return { w, scene, board };
}
test("converting a note preserves prose and creates exactly one owned Player Notes database per PC", async () => {
  const { w, scene } = await setup();
  const p = w.create("core.page", "Mara", scene.parentId);
  const doc = w.docs.get(p.id);
  w.applyType(p, "core.pc");
  w.applyType(p, "core.pc");
  const db = w.notesFor(p);
  assert.ok(db.database);
  assert.equal(w.list.filter((q) => q.parentId === p.id).length, 1);
  assert.equal(w.docs.get(p.id), doc);
  const note = w.create("core.page", "Secret map", db.id);
  const copy = w.duplicate(p);
  assert.notEqual(w.notesFor(copy).id, db.id);
  w.commit();
  await w.flush();
  const saved = await open();
  assert.equal(saved.notesFor(saved.pages.get(p.id)).id, db.id);
  assert.equal(saved.pages.get(note.id).parentId, db.id);
  assert.equal(
    saved.list.filter((q) => q.parentId === w.notesFor(copy).id).length,
    1,
  );
});
test("linked PC shares health while generic drops and copies have independent HP and inventory", async () => {
  const { w, scene, board } = await setup();
  const pc = w.create("core.pc", "Jangle", scene.parentId);
  pc.cover = "mage";
  pc.tokenStyle = { size: 2, color: "#ff5522" };
  const a = place(w, board, pc, point),
    b = place(w, board, pc, point);
  assert.equal(a.art, "mage");
  assert.equal(a.size, 2);
  sheetData(pc, a).properties["standard.hp"] = 5;
  assert.equal(sheetData(pc, b).properties["standard.hp"], 5);
  const mob = w.create("core.generic", "Goblin", scene.parentId);
  const item = w.create("core.item", "Spoon", scene.parentId);
  const inv = "standard.inventory";
  adjustItem(mob, inv, item.id, 1);
  const before = w.pages.size;
  const mobs = Array.from({ length: 5 }, () => place(w, board, mob, point));
  assert.equal(w.pages.size, before);
  const t = mobs[2];
  assert.equal(t.name, "Goblin #3");
  const data = sheetData(mob, t);
  data.properties["standard.hp"] = 4;
  adjustItem(data, inv, item.id, 2);
  saveInstance(t, data);
  const copy = board.add(point, t);
  assert.notEqual(copy.instance.id, t.instance.id);
  assert.equal(mob.quantities[inv][item.id], 1);
  assert.equal(mobs[0].instance.properties["standard.hp"], 10);
  assert.equal(mob.properties["standard.hp"], 10);
  assert.equal(
    parseBoard(JSON.stringify(board.data)).tokens.at(-1).instance.properties[
      "standard.hp"
    ],
    4,
  );
  w.setBoard(board.data);
  w.commit();
  await w.flush();
  const saved = await open();
  const g = saved.boards.get(scene.boardId).tokens.find((q) => q.id === t.id);
  assert.equal(g.instance.quantities[inv][item.id], 3);
  const named = promote(saved, scene, g, "Gregory");
  assert.equal(named.properties["standard.hp"], 4);
  assert.equal(named.quantities[inv][item.id], 3);
  assert.equal(g.target.objectId, named.id);
  assert.equal(g.instance, undefined);
});
test("copying a campaign remaps encounter inventory and creates new instance IDs", async () => {
  const { w, scene, board } = await setup();
  const mob = w.create("core.generic", "Rat", scene.parentId);
  const item = w.create("core.item", "Cheese", scene.parentId);
  adjustItem(mob, "standard.inventory", item.id, 2);
  const t = place(w, board, mob, point);
  const twin = w.duplicate(w.pages.get(scene.parentId));
  const pages = w.list.filter((p) => p.parentId === twin.id);
  const copy = w.boards.get(pages.find((p) => p.boardId).boardId).tokens.at(-1);
  assert.notEqual(t.instance.id, copy.instance.id);
  const cheese = pages.find((p) => p.title === "Cheese");
  assert.deepEqual(copy.instance.properties["standard.inventory"], [cheese.id]);
  assert.equal(copy.instance.quantities["standard.inventory"][cheese.id], 2);
});
test("a package can replace a presentation, and a workspace template gets a field-based fallback", async () => {
  const { w } = await setup();
  const item = w.create("core.item", "Stone", null);
  const base = definition(item).sheet;
  const render = () => {};
  register({
    id: "sample.sheet",
    version: "1",
    types: {},
    blocks: [],
    views: [],
    presentations: { "core.item": { ...base, render } },
  });
  try {
    assert.equal(sheetFor(w, item.typeId).render, render);
  } finally {
    definition(item).sheet = base;
  }
  w.schema.templates.push({
    id: "custom.test",
    name: "Lore",
    fields: ["standard.description"],
    doc: { type: "doc" },
  });
  assert.equal(sheetFor(w, "custom.test").fields[0].name, "Description");
});
test("relinking a reusable token clears independent state and never deletes its page", async () => {
  const { w, scene, board } = await setup();
  const mob = w.create("core.generic", "Wolf", scene.parentId);
  const t = place(w, board, mob, point);
  bind(w, t);
  assert.equal(t.instance, undefined);
  assert.equal(t.target, undefined);
  board.remove(t.id);
  assert.ok(w.pages.has(mob.id));
});
