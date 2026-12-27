import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace } from "../src/storage.ts";
import { newView, queryRows } from "../src/catalog.ts";
import {
  link,
  upgrade,
  setLocal,
  removeEntry,
  dependsOn,
} from "../src/membership.ts";
import {
  readSheet,
  writeSheet,
  seedDocument,
  inventory,
} from "../src/sections.ts";
import { materialize, key } from "../src/packages/revised.ts";
import {
  composition,
  definitions,
  prefix,
  initialize,
} from "../src/packages/components.ts";
import { discover } from "../src/actions.ts";
import { prepare, project, migrateWorld } from "../server/world.mjs";
import { patch } from "../server/workspace.mjs";
import { preview, resolveSource } from "../src/notecards.ts";

function fixture() {
  const w = new Workspace(),
    root = w.create("core.campaign", "Test", null);
  w.scope = root.id;
  const pc = w.create("five.pc", "Hero", root.id);
  return { w, pc, root, db: pc.database, read: () => readSheet(w, pc) };
}
const find = (name, kind) =>
  [...definitions.values()].find((r) => r.name === name && r.kind === kind);
const ref = (name, kind) => prefix + find(name, kind).id;
const worn = { "local.equipped": true };
test("legacy memberships, sparse children, shared local columns, duplicates and query rules", () => {
  const { w, root } = fixture(),
    db = w.create("core.database", "Stock", root.id);
  const child = w.create("core.page", "Child", db.id),
    item = w.create("core.page", "Longsword", root.id);
  const v = newView(),
    data = (db.database = { members: [item.id], views: [v] });
  upgrade(data);
  const field = {
    id: "local.price",
    name: "Price",
    kind: "number",
    options: [],
  };
  data.localFields.push(field);
  const rows = () => queryRows(w, db, v);
  const auto = rows().find((x) => x.page === child).row;
  assert.equal(data.entries.length, 1);
  assert.equal(auto.id, rows().find((x) => x.page === child).row.id);
  setLocal(data, auto, field, 3);
  const a = data.entries[0],
    b = link(data, item.id);
  setLocal(data, a, field, 20);
  setLocal(data, b, field, 10);
  item.title = "Sword";
  v.sort = field.id;
  assert.deepEqual(
    rows().map((x) => x.row.id),
    [auto.id, b.id, a.id],
  );
  const filtered = { ...v, rules: [{ key: field.id, op: "gt", value: "15" }] };
  assert.equal(queryRows(w, db, filtered)[0].row, a);
  removeEntry(data, b);
  removeEntry(data, auto);
  assert.equal(rows().length, 1);
  assert.equal(w.pages.get(item.id), item);
  assert.deepEqual(item.properties, {});
  const restored = structuredClone(data);
  upgrade(restored);
  assert.deepEqual(restored, data);
});
test("one designated collection drives classes, proficiency, AC, overrides and indirect card changes", () => {
  const { w, pc, db, root, read } = fixture();
  link(db, ref("Wizard", "class"), { "local.level": 3 });
  link(db, ref("Fighter", "class"), { "local.level": 2 });
  const copy = materialize(w, find("Shield", "equipment"), root.id);
  const shield = link(db, copy.id, worn);
  link(db, copy.id, worn);
  db.views[0].rules = [{ key: "title", op: "eq", value: "hidden" }];
  assert.equal(queryRows(w, pc, db.views[0]).length, 0);
  assert.equal(read().properties[key("level")], 5);
  assert.equal(composition(read()).stats.Proficiency.value, 3);
  assert.equal(composition(read()).stats.AC.value, 12);
  assert.ok(composition(read()).stats.AC.warnings.length);
  const card = { page: pc.id };
  const ac = () =>
    preview(resolveSource(w, card), card).find((f) => f.id === "standard.ac")
      .value;
  assert.equal(ac(), "12");
  const item = readSheet(w, copy);
  item.properties["five.armor"] = 3;
  item.title = "Oak";
  writeSheet(w, copy, item);
  assert(dependsOn(pc, new Set([copy.id])));
  assert.equal(ac(), "13");
  const other = w.duplicate(pc);
  other.database.entries[2].values["local.equipped"] = false;
  assert.equal(shield.values["local.equipped"], true);
  const actor = read();
  actor.properties["standard.ac"] = 15;
  writeSheet(w, pc, actor);
  assert.equal(ac(), "18");
  w.pages.delete(copy.id);
  assert.equal(ac(), "15");
  link(db, other.id);
  link(other.database, pc.id);
  assert.doesNotThrow(read);
});
test("stable spells, weapons and stale activity removal", () => {
  const { w, pc, read, db } = fixture();
  const spell = link(db, ref("Fireball", "spell"));
  const weapon = link(db, ref("Warhammer", "weapon"));
  const actions = () =>
    discover({
      actor: read(),
      enabled: (id) => w.enabled(id),
      read: (id) => w.pages.get(id),
    });
  const names = () => actions().map((a) => a.name);
  assert(!names().includes("Fireball"));
  assert(!names().includes("Warhammer"));
  spell.values["local.prepared"] = true;
  weapon.values["local.equipped"] = true;
  const cast = actions().find((a) => a.name === "Fireball");
  assert.equal(cast.entryId, spell.id);
  const id = cast.id;
  assert(names().includes("Warhammer"));
  db.entries.reverse();
  assert(actions().some((a) => a.id === id));
  removeEntry(db, spell);
  assert(!actions().some((a) => a.id === id));
  w.layout.disabled = { [w.scope]: ["five.revised"] };
  assert(!names().includes("Warhammer"));
});
test("character migration archives ambiguous choices and inventory once", () => {
  const { w, pc, root } = fixture();
  const item = w.create("core.item", "Homebrew", root.id);
  delete pc.database;
  delete pc.documentVersion;
  w.docs.set(pc.id, {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Keep my history" }],
      },
    ],
  });
  seedDocument(w, pc);
  const data = readSheet(w, pc);
  Object.assign(data.properties, {
    "five.class": "Wizard",
    "five.level": 6,
    "five.spells": "Fireball, Mystery",
    "standard.inventory": [item.id],
    "standard.equipped": [item.id],
    "standard.hp": 4,
  });
  data.quantities["standard.inventory"] = { [item.id]: 3 };
  writeSheet(w, pc, data);
  initialize(w, pc, true);
  const snap = JSON.stringify(w.campaignSnapshot(root.id));
  initialize(w, pc, true);
  assert.equal(JSON.stringify(w.campaignSnapshot(root.id)), snap);
  assert.match(snap, /Keep my history/);
  assert.equal(inventory(w.docs.get(pc.id)), undefined);
  assert.equal(pc.database.entries.length, 4);
  assert.match(pc.database.entries[2].unresolved, /Mystery/);
  assert.equal(pc.database.entries.at(-1).values["local.quantity"], 3);
  assert.equal(readSheet(w, pc).properties["standard.hp"], 4);
  assert.equal(readSheet(w, pc).properties["five.level"], 6);
});
test("campaign cloning remaps campaign links and relations while package identity survives IndexedDB", async () => {
  globalThis.indexedDB = new IDBFactory();
  const w = new Workspace();
  await w.open();
  const root = w.campaigns[0],
    pc = w.create("five.pc", "Ada", root.id),
    item = w.create("five.item", "Knife", root.id);
  link(pc.database, item.id, { "local.origin": [item.id] });
  const external = ref("Shield", "equipment");
  link(pc.database, external, worn);
  const clone = w.duplicate(root);
  w.commit();
  await w.flush();
  const restored = new Workspace();
  await restored.open();
  const campaign = restored.campaignSnapshot(clone.id);
  const copy = campaign.pages.find((p) => p.title === "Ada"),
    knife = campaign.pages.find((p) => p.title === "Knife");
  assert.notEqual(knife.id, item.id);
  assert.equal(copy.database.entries[0].source, knife.id);
  assert.deepEqual(copy.database.entries[0].values["local.origin"], [knife.id]);
  assert.equal(copy.database.entries[1].source, external);
  assert.equal(readSheet(restored, copy).properties["standard.ac"], 12);
  assert.deepEqual(migrateWorld(prepare(campaign)).pages, campaign.pages);
});
test("hosted owner edits entry, cannot alter definition or use revoked reference", () => {
  const { w, root, pc, db } = fixture(),
    item = materialize(w, find("Shield", "equipment"), root.id);
  link(db, item.id);
  const user = { id: "player", role: "player" },
    world = prepare(w.campaignSnapshot(root.id));
  world.acl.push(
    { page: pc.id, user: user.id, right: "owner" },
    { page: item.id, user: user.id, right: "view" },
  );
  function send(id, change) {
    const state = structuredClone(project(world, user));
    const page = state.pages.find((p) => p.id === id);
    change(page);
    patch(world, user, {
      pages: [
        {
          key: id,
          page,
          base: page.revision,
          doc: new Map(state.documents).get(id),
        },
      ],
    });
  }
  send(pc.id, (p) => (p.database.entries[0].values = worn));
  assert.equal(
    world.pages.find((p) => p.id === pc.id).database.entries[0].values[
      "local.equipped"
    ],
    true,
  );
  assert.throws(() => send(item.id, (p) => (p.title = "Forbidden")));
  assert.throws(() =>
    send(
      pc.id,
      (p) => (p.database.entries[0].values = { "local.quantity": "bad" }),
    ),
  );
  world.acl[1].right = "none";
  const hidden = project(world, user).pages.find((p) => p.id === pc.id);
  assert(!JSON.stringify(hidden).includes(item.id));
  assert.throws(() => send(pc.id, (p) => link(p.database, item.id)));
  world.acl[0].right = "view";
  assert.throws(() => send(pc.id, (p) => (p.database.entries = [])));
});

test("ambiguity and unavailable package records require explicit repair", () => {
  const { w, pc } = fixture();
  delete pc.database;
  delete pc.documentVersion;
  w.docs.set(pc.id, { type: "doc", content: [] });
  seedDocument(w, pc);
  const data = readSheet(w, pc);
  data.properties["five.spells"] = "Fireball";
  writeSheet(w, pc, data);
  const duplicate = { ...find("Fireball", "spell"), id: "different.id" };
  definitions.set(duplicate.id, duplicate);
  try {
    initialize(w, pc, true);
  } finally {
    definitions.delete(duplicate.id);
  }
  const unresolved = pc.database.entries[0];
  assert.match(unresolved.unresolved, /Fireball/);
  assert.equal(composition(readSheet(w, pc)).parts.length, 0);
  assert.equal(composition(readSheet(w, pc)).stats.AC.warnings.length, 1);
});
test("retyping an existing Standard PC retains notes and seeds missing abilities", () => {
  const { w, root } = fixture();
  const sample = w.create("core.pc", "McGummer", root.id);
  const notes = w.notesFor(sample);
  const base = readSheet(w, sample);
  base.properties["standard.hp"] = 3;
  writeSheet(w, sample, base);
  w.applyType(sample, "five.pc");
  assert.equal(w.notesFor(sample), notes);
  const hero = readSheet(w, sample);
  assert.equal(hero.properties["standard.hp"], 3);
  assert.equal(hero.properties["five.wis"], 10);
  assert.equal(hero.properties["five.con"], 10);
  assert.ok(sample.database.explicitOnly);
});
test("editor can change local values but cannot change the owner schema", () => {
  const { w, root } = fixture();
  const db = w.create("core.database", "Team", root.id);
  const f = { id: "local.status", name: "Status", kind: "check", options: [] };
  db.database.localFields.push(f);
  const target = w.create("core.page", "Member", root.id);
  link(db.database, target.id);
  const world = prepare(w.campaignSnapshot(root.id)),
    user = { role: "player", id: "x" };
  world.acl.push(
    { page: db.id, user: user.id, right: "edit" },
    { page: target.id, user: user.id, right: "view" },
  );
  const send = (fn) => {
    const projected = structuredClone(project(world, user));
    const page = projected.pages.find((p) => p.id === db.id);
    fn(page.database);
    patch(world, user, {
      pages: [
        {
          key: db.id,
          page,
          doc: new Map(projected.documents).get(db.id),
          base: page.revision,
        },
      ],
    });
  };
  send((db) => (db.entries[0].values[f.id] = true));
  assert.throws(() => send((db) => (db.localFields[0].name = "Changed")));
  assert.throws(() => send((db) => db.entries.push(db.entries[0])));
  assert.throws(() => send((db) => (db.entries[0].values[f.id] = "true")));
});
