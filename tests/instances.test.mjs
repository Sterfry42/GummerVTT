import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace } from "../src/storage.ts";

import {
  addMember,
  convert,
  link,
  duplicateEntry,
  moveEntry,
  transfer,
} from "../src/membership.ts";
import { queryRows, search } from "../src/catalog.ts";
import { resolveSource } from "../src/notecards.ts";
import { components, composition } from "../src/packages/components.ts";
import { place, sceneObjects, promote, migrateToken } from "../src/entities.ts";
import { Board, newBoard } from "../src/model.ts";
import { readSheet, writeSheet } from "../src/sections.ts";
import { prepare, project } from "../server/world.mjs";
import { patch } from "../server/workspace.mjs";

function embed(w, parent, p, values = {}) {
  return addMember(w, parent.database, p.id, values, "instance");
}
function setup(w, root) {
  const pc = w.create("five.pc", "Steven", root);
  const wand = w.create("five.item", "Wand", root);
  const rule = w.create("core.page", "Shared rule", root);
  wand.database = components();
  wand.properties.charges = 2;
  const gem = w.create("core.item", "Gem", root);
  embed(w, wand, gem);
  link(wand.database, rule.id);
  const a = embed(w, pc, wand, { "local.equipped": true });
  const b = duplicateEntry(pc.database, a);
  return { pc, wand, rule, a, b };
}
test("owned snapshots survive reload, retain ordinary links, stay pinnable and transfer independently", async () => {
  globalThis.indexedDB = new IDBFactory();
  const w = new Workspace();
  await w.open();
  const root = w.active.parentId;
  const { pc, wand, a, b, rule } = setup(w, root);
  const recipient = w.create("five.pc", "Recipient", root);
  const gem = a.instance.database.entries[0].instance;
  gem.title = "Unique embedded gem";
  w.docs.set(gem.id, {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Nested notes" }] },
    ],
  });
  w.commit(gem);
  assert.equal(w.list.includes(gem), false);
  assert.equal(search(w, gem.title).length, 0);
  assert.equal(resolveSource(w, { page: gem.id }).title, gem.title);
  assert.equal(
    queryRows(w, pc, pc.database.views[0]).find((x) => x.row === a).original,
    a.instance,
  );
  assert.equal(composition(readSheet(w, pc)).parts.length, 2);
  assert.notEqual(
    a.instance.database.entries[0].id,
    b.instance.database.entries[0].id,
  );
  assert.notEqual(gem.id, b.instance.database.entries[0].instance.id);
  assert.equal(b.instance.database.entries[1].source, rule.id);
  a.instance.properties.charges--;
  assert.equal(transfer(pc.database, recipient.database, a, 1), true);
  w.remove(wand);
  w.commitTogether([pc, recipient]);
  await w.flush();
  const fresh = new Workspace();
  await fresh.open();
  assert.equal(fresh.pages.get(a.source).properties.charges, 1);
  assert.equal(fresh.pages.get(b.source).properties.charges, 2);
  assert.equal(fresh.owner(gem.id).root.id, recipient.id);
  assert.equal(
    fresh.pages.get(recipient.id).database.entries[0].values["local.equipped"],
    false,
  );
  assert.equal(
    fresh.docs.get(gem.id).content[0].content[0].text,
    "Nested notes",
  );
});
test("hosted owners edit nested instances but cannot edit a linked page or see private subtrees", () => {
  const w = new Workspace(),
    root = w.create("core.campaign", "Adventure", null);
  const { pc, a, rule } = setup(w, root.id);
  const gem = a.instance.database.entries[0].instance;
  gem.doc.content.push({
    type: "gmSection",
    content: [{ type: "text", text: "secret text" }],
  });
  const world = prepare(w.campaignSnapshot(root.id));
  const player = { id: "player", role: "player" };
  world.acl.push(
    { page: pc.id, user: player.id, right: "owner" },
    { page: rule.id, user: player.id, right: "view" },
  );
  const view = structuredClone(project(world, player));
  assert.ok(!JSON.stringify(view).includes("secret text"));
  const submit = (page) =>
    patch(world, player, {
      pages: [
        {
          page,
          key: page.id,
          base: page.revision,
          doc: new Map(view.documents).get(page.id),
        },
      ],
    });
  const hero = view.pages.find((p) => p.id === pc.id);
  hero.database.entries[0].instance.database.entries[0].instance.title =
    "Customized";
  submit(hero);
  const saved = world.pages.find((p) => p.id === pc.id).database.entries[0]
    .instance.database.entries[0].instance;
  assert.equal(saved.title, "Customized");
  assert.ok(JSON.stringify(saved.doc).includes("secret text"));
  assert.throws(() => submit(view.pages.find((p) => p.id === rule.id)));
});
test("Scene Objects preserve placement, nested state, and legacy health through promotion and hosted saves", () => {
  const w = new Workspace(),
    root = w.create("core.campaign", "Arena", null);
  const scene = w.create("table.scene", "Bridge", root.id, newBoard());
  const board = new Board(w.boards.get(scene.boardId));
  const bandit = w.create("core.generic", "Bandit", root.id);
  bandit.database = components();
  embed(w, bandit, w.create("core.item", "Sword", root.id));
  const point = { x: 80, y: 80 };
  const a = place(w, board, bandit, point),
    b = place(w, board, bandit, point);
  a.hidden = true;
  a.instance.properties["standard.hp"] = 3;
  a.name = "Captain";
  a.instance.properties["standard.ac"] = 16;
  const blade = w.create("core.item", "+1 weapon", root.id);
  link(a.instance.database, blade.id, { "local.equipped": true });
  a.instance.doc.content.push({
    type: "paragraph",
    content: [{ type: "text", text: "Guards the bridge" }],
  });
  w.setBoard(board.data);
  const copy = board.add(point, a);
  assert.notEqual(
    copy.instance.database.entries[0].source,
    a.instance.database.entries[0].source,
  );
  a.instance.doc.content.at(-1).content[0].text = "Patrols the road";
  assert.equal(
    copy.instance.doc.content.at(-1).content[0].text,
    "Guards the bridge",
  );
  assert.equal(copy.instance.database.entries.at(-1).source, blade.id);
  assert.equal(b.instance.database.entries.length, 1);
  const data = readSheet(w, bandit);
  data.properties["standard.hp"] = 9;
  data.properties["standard.ac"] = 12;
  writeSheet(w, bandit, data);
  assert.equal(readSheet(w, a.instance).properties["standard.hp"], 3);
  assert.equal(b.instance.properties["standard.hp"], 10);
  assert.equal(readSheet(w, copy.instance).properties["standard.ac"], 16);
  assert.equal(readSheet(w, bandit).properties["standard.ac"], 12);
  const legacy = {
    ...b,
    instance: { id: b.instance.id, properties: { "standard.hp": 4 } },
  };
  assert.equal(migrateToken(w, legacy), true);
  assert.equal(readSheet(w, legacy.instance).properties["standard.hp"], 4);
  w.remove(bandit);
  const world = prepare(structuredClone(w.campaignSnapshot(root.id)));
  const before = sceneObjects(board).entries[0];
  const captain = promote(w, scene, a, "Captain");
  const after = sceneObjects(board).entries[0];
  assert.deepEqual(after.values, before.values);
  assert.equal(before.id, after.id);
  assert.equal(after.source, captain.id);
  assert.equal(after.instance, undefined);
  patch(
    world,
    { id: "gm", role: "gm" },
    {
      pages: [
        {
          key: captain.id,
          base: null,
          page: captain,
          doc: w.docs.get(captain.id),
        },
      ],
      boards: [{ key: board.data.id, base: 0, data: board.data }],
    },
  );
  assert.equal(world.boards[0][1].tokens.length, 3);
  assert.equal(
    new Map(world.documents).get(captain.id).content.at(-1).content[0].text,
    "Patrols the road",
  );
  assert.equal(
    world.boards[0][1].tokens[2].instance.doc.content.at(-1).content[0].text,
    "Guards the bridge",
  );
  assert.equal(
    world.pages.find((p) => p.id === captain.id).database.entries.at(-1).source,
    blade.id,
  );
  assert.equal(
    world.boards[0][1].tokens[2].instance.properties["standard.hp"],
    3,
  );
});
test("collection defaults, override, conversion and movement preserve the intended identity", () => {
  const w = new Workspace(),
    root = w.create("core.campaign", "Test", null);
  const source = w.create("core.item", "Sword", root.id);
  const pack = components(),
    target = components();
  const ref = addMember(w, pack, source.id);
  assert.equal(ref.instance, undefined);
  pack.defaultKind = "instance";
  const copy = addMember(w, pack, source.id, { "local.equipped": true });
  const override = addMember(w, pack, source.id, {}, "link");
  assert.equal(override.instance, undefined);
  assert.ok(copy.instance);
  const original = ref.id;
  ref.values["local.equipped"] = true;
  assert.ok(convert(w, ref));
  assert.equal(ref.id, original);
  assert.equal(ref.values["local.equipped"], true);
  assert.ok(moveEntry(pack, target, ref));
  assert.equal(target.entries[0], ref);
  assert.deepEqual(ref.values, {});
  assert.notEqual(ref.source, copy.source);
});
