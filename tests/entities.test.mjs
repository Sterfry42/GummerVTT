import { readSheet, writeSheet, setImage, artwork } from "../src/sections.ts";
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
  sheetInstance,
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
  pc.cover = "smith";
  setImage(w, pc, "Portrait", "mage");
  pc.tokenStyle = { size: 2, color: "#ff5522" };
  const a = place(w, board, pc, point),
    b = place(w, board, pc, point);
  assert.equal(a.art, "mage");
  assert.equal(a.size, 2);
  const edited = sheetData(w, pc, a);
  edited.properties["standard.hp"] = 5;
  writeSheet(w, pc, edited);
  assert.equal(sheetData(w, pc, b).properties["standard.hp"], 5);
  const mob = w.create("core.generic", "Goblin", scene.parentId);
  const item = w.create("core.item", "Spoon", scene.parentId);
  const inv = "standard.inventory";
  const first = readSheet(w, mob);
  adjustItem(first, inv, item.id, 1);
  writeSheet(w, mob, first);
  const before = w.pages.size;
  const mobs = Array.from({ length: 5 }, () => place(w, board, mob, point));
  assert.equal(w.pages.size, before);
  const t = mobs[2];
  assert.equal(t.name, "Goblin #3");
  const data = sheetData(w, mob, t);
  data.properties["standard.hp"] = 4;
  adjustItem(data, inv, item.id, 2);
  saveInstance(t, data);
  const copy = board.add(point, t);
  assert.notEqual(copy.instance.id, t.instance.id);
  assert.equal(readSheet(w, mob).quantities[inv][item.id], 1);
  assert.equal(mobs[0].instance.properties["standard.hp"], 10);
  assert.equal(readSheet(w, mob).properties["standard.hp"], 10);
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
  assert.equal(readSheet(saved, named).properties["standard.hp"], 4);
  assert.equal(readSheet(saved, named).quantities[inv][item.id], 3);
  assert.equal(g.target.objectId, named.id);
  assert.equal(g.instance, undefined);
});
test("copying a campaign remaps encounter inventory and creates new instance IDs", async () => {
  const { w, scene, board } = await setup();
  const mob = w.create("core.generic", "Rat", scene.parentId);
  const item = w.create("core.item", "Cheese", scene.parentId);
  const first = readSheet(w, mob);
  adjustItem(first, "standard.inventory", item.id, 2);
  writeSheet(w, mob, first);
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
  w.schema.fields.push({
    id: "custom.description",
    name: "Description",
    kind: "text",
    options: [],
  });
  w.schema.templates.push({
    id: "custom.test",
    name: "Lore",
    fields: ["custom.description"],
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
import { block, uid } from "../src/packages/registry.ts";
import {
  section,
  table,
  cell,
  query,
  words,
  inventory,
} from "../src/sections.ts";
test("visible headings and row names control lookups, even on a bound table", async () => {
  const { w } = await setup();
  const p = w.create("core.pc", "Steven", null),
    doc = w.docs.get(p.id);
  assert.deepEqual(p.properties, {});
  const h = section(doc, "State").heading;
  const canonical = table(doc, "State");
  const unrelated = structuredClone(canonical);
  unrelated.attrs.id = uid();
  doc.content.splice(doc.content.indexOf(h) + 1, 0, unrelated);
  assert.equal(query(doc, "State.table"), canonical);
  h.content[0].text = "Vitals";
  assert.equal(readSheet(w, p).properties["standard.hp"], undefined);
  h.content[0].text = "State";
  const label = canonical.content[0].content[0].content[0].content[0];
  label.text = "Blood";
  assert.equal(readSheet(w, p).properties["standard.hp"], undefined);
  label.text = "Current Health";
  assert.equal(readSheet(w, p).properties["standard.hp"], 10);
  doc.content.splice(doc.content.indexOf(canonical), 1);
  assert.equal(table(doc, "State"), undefined);
  delete h.attrs.tableId;
  assert.equal(table(doc, "State"), unrelated);
});
test("section range keeps nested headings and prose until a peer", () => {
  const h = (name, level) => block("heading", name, { level });
  const doc = {
    type: "doc",
    content: [
      h("Backstory", 2),
      h("Origins", 3),
      block("paragraph", "First"),
      h("New Day", 3),
      block("paragraph", "Second"),
      h("Inventory", 2),
    ],
  };
  assert.deepEqual(query(doc, "backstory").map(words), [
    "Origins",
    "First",
    "New Day",
    "Second",
  ]);
  assert.deepEqual(query(doc, "Backstory.Origins").map(words), ["First"]);
});
test("old fields migrate once, preserving zero, inventory, prose, and deletions on reopen", async () => {
  const { w } = await setup();
  const p = w.create("core.page", "Legacy", null);
  p.typeId = "core.pc";
  p.cover = "smith";
  p.tokenStyle = { art: "wolf" };
  const id = w.create("core.item", "Potion", null).id;
  w.docs.get(p.id).content = [block("paragraph", "Authored lore")];
  p.properties = {
    "standard.hp": 0,
    "standard.max": 21,
    "standard.inventory": [id],
    tag: "unaffected",
  };
  p.quantities = { "standard.inventory": { [id]: 3 } };
  w.commit(p);
  await w.flush();
  const next = await open(),
    pc = next.pages.get(p.id),
    doc = next.docs.get(p.id);
  assert.equal(readSheet(next, pc).properties["standard.hp"], 0);
  assert.equal(artwork(next, pc), "wolf");
  assert.equal(inventory(doc).attrs.rows[0].quantity, 3);
  assert.equal(pc.properties.tag, "unaffected");
  assert.ok(words(doc).includes("Authored lore"));
  const h = section(doc, "State").heading;
  doc.content.splice(doc.content.indexOf(h), 2);
  next.commit(pc);
  await next.flush();
  const again = await open();
  assert.equal(section(again.docs.get(pc.id), "State"), undefined);
  assert.equal(
    readSheet(again, again.pages.get(pc.id)).properties["standard.hp"],
    undefined,
  );
});
test("notebook edits reach the sheet, sheet edits change only their cells and copies retain table bindings", async () => {
  const { w } = await setup(),
    p = w.create("core.pc", "S", null),
    doc = w.docs.get(p.id);
  cell(doc, "Attributes", "Dexterity").content[0].text = "8";
  const d = readSheet(w, p);
  assert.equal(d.properties["standard.dex"], 8);
  d.properties["standard.hp"] = 3;
  writeSheet(w, p, d);
  assert.equal(words(cell(doc, "State", "Current Health")), "3");
  assert.equal(p.properties["standard.hp"], undefined);
  const twin = w.duplicate(p);
  assert.equal(readSheet(w, twin).properties["standard.hp"], 3);
  assert.notEqual(
    table(doc, "State").attrs.id,
    table(w.docs.get(twin.id), "State").attrs.id,
  );
});
import { captureSheet } from "../src/sections.ts";
import { install } from "../src/catalog.ts";
test("saving a new type captures visible headings and makes separate notes", async () => {
  const { w } = await setup(),
    p = w.create("core.pc", "S", null),
    doc = w.docs.get(p.id);
  assert.equal(query(doc, "character.attributes.dex", definition(p).sheet), 10);
  section(doc, "Attributes").heading.content[0].text = "Talents";
  assert.equal(readSheet(w, p).properties["standard.dex"], undefined);
  const t = {
    id: "custom." + uid(),
    name: "Investigator",
    fields: [],
    doc: structuredClone(doc),
    notesId: w.notesFor(p).id,
    sheet: captureSheet(doc, definition(p).sheet, "Investigator"),
  };
  w.schema.templates.push(t);
  install(t);
  w.saveSchema();
  const q = w.create(t.id, "Sam", null);
  assert.equal(readSheet(w, q).properties["standard.dex"], 10);
  assert.notEqual(w.notesFor(q).id, t.notesId);
  assert.equal(
    query(w.docs.get(q.id), "Player Notes.database").attrs.objectId,
    w.notesFor(q).id,
  );
  w.commit();
  await w.flush();
  const next = await open();
  assert.equal(
    readSheet(next, next.pages.get(q.id)).properties["standard.dex"],
    10,
  );
});
test("token image overrides portrait, never cover, even after a change and reload", async () => {
  const { w, board, scene } = await setup(),
    pc = w.create("core.pc", "M", null);
  pc.cover = "wolf";
  assert.equal(artwork(w, pc), "");
  setImage(w, pc, "Portrait", "mage");
  const t = place(w, board, pc, point);
  setImage(w, pc, "Token", "smith");
  assert.equal(artwork(w, w.pages.get(t.target.objectId)), "smith");
  w.setBoard(board.data);
  w.commit(pc);
  await w.flush();
  const next = await open(),
    saved = next.pages.get(pc.id);
  assert.equal(artwork(next, saved), "smith");
  setImage(next, saved, "Token", "");
  assert.equal(artwork(next, saved), "mage");
});
test("an authored table survives conversion and equipment lives in its inventory database", async () => {
  const { w } = await setup(),
    note = w.create("core.page", "Written first", null),
    doc = w.docs.get(note.id);
  const example = w.create("core.pc", "Template", null);
  doc.content = [
    block("heading", "State", { level: 2 }),
    structuredClone(table(w.docs.get(example.id), "State")),
  ];
  cell(doc, "State", "Current Health").content[0].text = "6";
  w.applyType(note, "core.pc");
  const v = readSheet(w, note);
  assert.equal(v.properties["standard.hp"], 6);
  const item = w.create("core.item", "Bow", null);
  adjustItem(v, "standard.inventory", item.id, 2);
  v.properties["standard.equipped"] = [item.id];
  writeSheet(w, note, v);
  assert.deepEqual(inventory(doc).attrs.rows, [
    { id: item.id, quantity: 2, equipped: true },
  ]);
  assert.equal(note.properties["standard.inventory"], undefined);
});

test("instance sheets follow a new snapshot without crossing into another instance or definition", async () => {
  const { w, scene, board } = await setup();
  const source = w.create("core.generic", "Bandit", scene.parentId);
  const a = place(w, board, source, point);
  const b = place(w, board, source, point);
  const snapshot = new Board(structuredClone(board.data));
  const next = snapshot.find(a.id);
  next.instance.properties["standard.hp"] = 1;
  assert.equal(sheetInstance(snapshot, source, a), next);
  assert.notEqual(sheetInstance(snapshot, source, b), next);
  assert.equal(sheetInstance(snapshot, scene, a), undefined);
  bind(w, next, source);
  assert.equal(sheetInstance(snapshot, source, a), undefined);
  snapshot.remove(b.id);
  assert.equal(sheetInstance(snapshot, source, b), undefined);
});
