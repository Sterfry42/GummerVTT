import { link as addMembership } from "../src/membership.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace, portable } from "../src/storage.ts";
import { newBoard } from "../src/model.ts";
import { block } from "../src/packages/registry.ts";
async function legacy(data) {
  globalThis.indexedDB = new IDBFactory();
  await new Promise((resolve, reject) => {
    const req = indexedDB.open("gummer", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("boards").put(data, "current");
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
    req.onerror = reject;
  });
}
const open = async () => {
  const ws = new Workspace();
  await ws.open();
  return ws;
};
test("upgrade once, extract and reassemble images without replacing current", async () => {
  const data = newBoard(true);
  data.tokens[0].art = "data:image/png;base64,AAAA";
  await legacy(data);
  const ws = await open();
  assert.equal(ws.active.boardId, data.id);
  assert.match(ws.boards.get(data.id).tokens[0].art, /^asset:/);
  assert.deepEqual(portable(ws.boards.get(data.id)), data);
  const next = await open();
  assert.equal(next.list.length, 2);
  assert.equal(next.active.id, ws.active.id);
});
test("invalid legacy record is left intact and never replaced by demo data", async () => {
  const data = { version: 0 };
  await legacy(data);
  const ws = new Workspace();
  await assert.rejects(ws.open());
  const req = ws.db.transaction("boards").objectStore("boards").get("current");
  const saved = await new Promise(
    (resolve) => (req.onsuccess = () => resolve(req.result)),
  );
  assert.deepEqual(saved, data);
});
test("stale tab cannot overwrite current workspace", async () => {
  globalThis.indexedDB = new IDBFactory();
  const a = await open(),
    b = await open();
  a.active.title = "Authoritative";
  a.commit(a.active);
  await a.flush();
  b.active.title = "Stale";
  b.commit(b.active);
  await b.flush();
  assert.ok(b.failed);
  assert.equal((await open()).active.title, "Authoritative");
});
test("duplicating a tree remaps owned boards, tokens and internal references only", async () => {
  globalThis.indexedDB = new IDBFactory();
  const w = await open(),
    scene = w.active;
  const child = w.create("core.page", "Inner", scene.id);
  const doc = w.docs.get(scene.id);
  const refs = [child.id, scene.parentId].map((objectId) =>
    block("pageLink", "", { objectId }),
  );
  doc.content.push(block("paragraph", "", {}, refs));
  const copy = w.duplicate(scene);
  const cloned = w.docs.get(copy.id);
  const links = cloned.content.at(-1).content;
  assert.equal(
    links[0].attrs.objectId,
    w.list.find((p) => p.parentId === copy.id).id,
  );
  assert.equal(links[1].attrs.objectId, scene.parentId);
  assert.notEqual(cloned.content[0].attrs.id, doc.content[0].attrs.id);
  assert.notEqual(copy.boardId, scene.boardId);
  assert.notEqual(
    w.boards.get(copy.boardId).tokens[0].id,
    w.boards.get(scene.boardId).tokens[0].id,
  );
});
import { rows, backlinks, search, install, newView } from "../src/catalog.ts";
async function sample() {
  globalThis.indexedDB = new IDBFactory();
  const w = await open(),
    db = w.list.find((p) => p.database),
    hero = w.list.find((p) => p.title === "McGummer");
  return { w, db, hero };
}
test("filtered views share underlying records and reuse ordered relation results", async () => {
  const { w, db, hero } = await sample();
  const [gallery, all, players] = db.database.views;
  assert.equal(rows(w, db, gallery).length, 4);
  assert.equal(rows(w, db, players).length, 2);
  assert.equal(rows(w, db, players)[1], hero);
  const [role, location] = w.schema.fields;
  hero.properties[role.id] = "NPC";
  assert.equal(rows(w, db, players).length, 1);
  all.rules = [
    { key: location.id, op: "eq", value: w.active.id },
    { key: role.id, op: "eq", value: "NPC" },
  ];
  assert.equal(rows(w, db, all).length, 2);
  db.database.views.splice(1, 1);
  w.commit(hero);
  w.commit(db);
  await w.flush();
  const reloaded = await open();
  assert.equal(reloaded.pages.get(hero.id).properties[role.id], "NPC");
  assert.equal(reloaded.pages.get(db.id).database.views.length, 2);
});
test("membership is independent of sidebar parentage and scopes", async () => {
  const { w, db, hero } = await sample();
  const view = newView();
  assert.equal(rows(w, db, view).length, 0);
  addMembership(db.database, hero.id);
  assert.equal(rows(w, db, view)[0], hero);
  assert.notEqual(hero.parentId, db.id);
  view.scope = "workspace";
  assert.equal(rows(w, db, view).length, w.list.length - 1);
});
test("typed comparisons, empty fields, false and numeric sort", async () => {
  const { w, db, hero } = await sample();
  const v = db.database.views[0];
  hero.properties.hp = 12;
  hero.properties.awake = false;
  const ally = rows(w, db, v)[0];
  ally.properties.hp = 2;
  v.sort = "hp";
  assert.deepEqual(rows(w, db, v).slice(0, 2), [ally, hero]);
  v.rules = [
    { key: "hp", op: "gt", value: "5" },
    { key: "awake", op: "eq", value: "false" },
  ];
  assert.equal(rows(w, db, v)[0], hero);
  v.rules = [
    { key: "hp", op: "empty", value: "" },
    { key: w.schema.fields[0].id, op: "filled", value: "" },
  ];
  assert.equal(rows(w, db, v).length, 2);
});
test("mentions keep exact source blocks across renames, deletion and restoration", async () => {
  const { w, hero } = await sample();
  const scene = w.active;
  const paragraph = block("paragraph", "", {}, [
    block("pageLink", "", { objectId: hero.id }),
  ]);
  w.docs.get(scene.id).content.push(paragraph);
  hero.title = "Captain McGummer";
  const links = backlinks(w, hero.id);
  assert.equal(
    links.find((h) => h.label === "Mention").blockId,
    paragraph.attrs.id,
  );
  assert.ok(links.some((h) => h.label === "Token"));
  assert.ok(search(w, "Captain McGummer").some((h) => h.page === scene));
  assert.equal(search(w, "craftsman", hero.id).length, 1);
  w.docs.get(scene.id).content.pop();
  assert.ok(!backlinks(w, hero.id).some((h) => h.label === "Mention"));
  w.docs.get(scene.id).content.push(paragraph);
  assert.equal(
    backlinks(w, hero.id).filter((h) => h.label === "Mention").length,
    1,
  );
});
test("copy a campaign without leaking its scope, relations or embedded links to the original", async () => {
  const { w, hero, db } = await sample(),
    root = w.pages.get(db.parentId);
  const copy = w.duplicate(root),
    cards = w.list.find((p) => p.parentId === copy.id && p.database);
  const twin = rows(w, cards, cards.database.views[0]).find(
    (p) => p.title === hero.title,
  );
  assert.notEqual(twin.id, hero.id);
  assert.notDeepEqual(
    twin.properties[w.schema.fields[1].id],
    hero.properties[w.schema.fields[1].id],
  );
  assert.equal(w.docs.get(copy.id).content[0].attrs.objectId, cards.id);
});
test("page type templates create independent blocks and empty fields after reload", async () => {
  const { w, hero } = await sample();
  const t = {
    id: "custom.test",
    name: "Hero",
    fields: Object.keys(hero.properties),
    doc: w.docs.get(hero.id),
  };
  w.schema.templates.push(t);
  install(t);
  w.saveSchema();
  w.commit();
  await w.flush();
  const next = await open();
  const p = next.create(t.id, "Knight", null);
  assert.notEqual(
    next.docs.get(p.id).content[0].attrs.id,
    t.doc.content[0].attrs.id,
  );
  assert.deepEqual(
    p.properties,
    Object.fromEntries(t.fields.map((id) => [id, null])),
  );
});
import { quantity } from "../src/catalog.ts";
test("two owners reference the same item with independent quantities and preserve them on copy", async () => {
  const { w, db, hero } = await sample();
  const ally = rows(w, db, db.database.views[0])[0];
  const item = w.create("core.page", "Elixir", db.parentId);
  const f = {
    id: "inventory",
    name: "Inventory",
    kind: "relation",
    options: [],
    counted: true,
  };
  w.schema.fields.push(f);
  w.saveSchema();
  for (const [p, count] of [
    [hero, 3],
    [ally, 1],
  ]) {
    p.properties.inventory = [item.id];
    p.quantities = { inventory: { [item.id]: count } };
    w.commit(p);
  }
  const root = w.pages.get(db.parentId);
  const copy = w.duplicate(root);
  w.commit();
  await w.flush();
  const reloaded = await open();
  const clonedItem = reloaded.list.find(
    (p) => p.title === "Elixir" && p.parentId === copy.id,
  );
  assert.deepEqual(
    backlinks(reloaded, clonedItem.id)
      .map((h) => h.context)
      .sort(),
    ["Inventory × 1", "Inventory × 3"],
  );
  assert.equal(quantity(reloaded.pages.get(hero.id), f, item.id), " × 3");
});
test("Notebook and Tabletop restore separate navigation after a reload", async () => {
  globalThis.indexedDB = new IDBFactory();
  const ws = await open();
  const scene = ws.active;
  const note = ws.list.find((p) => !p.boardId && !p.database);
  ws.layout.active = note.id;
  ws.layout.closed = [note.id];
  ws.layout.collapsed = false;
  const tabs = [...ws.layout.tabs];
  assert.equal(ws.changePerspective(true, false).id, scene.id);
  assert.equal(ws.layout.collapsed, true);
  assert.deepEqual(ws.layout.closed, []);
  const second = ws.create("table.scene", "Dock", null);
  ws.layout.active = second.id;
  ws.layout.closed = [scene.id];
  ws.commit(second);
  await ws.flush();
  const restored = await open();
  assert.equal(restored.layout.tabletop, true);
  assert.equal(restored.changePerspective(false, false).id, note.id);
  assert.deepEqual(restored.layout.closed, [note.id]);
  assert.equal(restored.layout.collapsed, false);
  assert.deepEqual(restored.layout.tabs, [...new Set([...tabs, note.id])]);
  assert.equal(restored.changePerspective(true, false).id, second.id);
  assert.deepEqual(restored.layout.closed, [scene.id]);
});
test("removed scenes fall back safely and empty Tabletop creates no data", async () => {
  globalThis.indexedDB = new IDBFactory();
  const ws = await open();
  const scene = ws.active;
  const note = ws.list.find((p) => !p.boardId);
  ws.layout.active = note.id;
  const other = ws.create("table.scene", "Hills", null);
  ws.changePerspective(true, false, other);
  ws.changePerspective(false, false);
  ws.remove(other);
  assert.equal(ws.changePerspective(true, true).id, scene.id);
  assert.ok(!ws.layout.tabs.includes(other.id));
  ws.changePerspective(false, false);
  ws.remove(scene);
  const size = ws.pages.size;
  assert.equal(ws.changePerspective(true, false), undefined);
  assert.equal(ws.pages.size, size);
  assert.equal(ws.changePerspective(false, false).id, note.id);
});
