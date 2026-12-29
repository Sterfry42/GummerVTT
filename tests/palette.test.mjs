import { link as addMembership } from "../src/membership.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace } from "../src/storage.ts";
import { definition, block } from "../src/packages/registry.ts";
import { install, rows, defaultType } from "../src/catalog.ts";
import { commandsFor, matchesFor } from "../src/palette.ts";
import {
  lostBinding,
  allowCustomization,
  cell,
  section,
  table,
  words,
} from "../src/sections.ts";
async function workspace() {
  globalThis.indexedDB = new IDBFactory();
  const w = new Workspace();
  await w.open();
  return w;
}
test("standard campaigns own three ordinary databases and retain user changes", async () => {
  const w = await workspace();
  const campaign = w.createCampaign("Seven");
  const blank = w.createCampaign("Blank", false);
  assert.deepEqual(
    w.docs.get(blank.id).content.map((n) => n.type),
    ["paragraph"],
  );
  assert.ok(!w.list.some((p) => p.parentId === blank.id));
  w.enterCampaign(campaign.id);
  const doc = w.docs.get(campaign.id);
  assert.deepEqual(doc.content.filter((n) => n.type === "heading").map(words), [
    "Summary",
    "Player Characters",
    "Campaign Pages",
    "Sessions",
  ]);
  const [party, notes, sessions] = doc.content
    .filter((n) => n.type === "databaseView")
    .map((n) => w.pages.get(n.attrs.objectId));
  assert.deepEqual(
    [party, notes, sessions].map((p) => defaultType(w, p)),
    ["core.pc", "core.page", "core.session"],
  );
  for (const db of [party, notes, sessions]) {
    assert.equal(db.parentId, campaign.id);
    assert.equal(db.database.views[0].rules.length, 0);
  }
  const hero = w.create(defaultType(w, party), "Hero", party.id);
  const other = w.create("core.page", "Not a character", party.id);
  const outside = w.create("core.pc", "Wandering Hero", notes.id);
  const view = party.database.views[0];
  const names = () => rows(w, party, view).map((p) => p.title);
  assert.deepEqual(names(), ["Hero", "Not a character"]);
  assert.ok(w.notesFor(hero));
  addMembership(party.database, outside.id);
  assert.equal(names().length, 3);
  assert.equal(outside.parentId, notes.id);
  party.database.defaultType = "core.item";
  party.title = "The Boys";
  doc.content = doc.content.filter((n) => n.attrs.objectId !== party.id);
  w.commit(party);
  w.commit(campaign);
  await w.flush();
  const fresh = new Workspace();
  await fresh.open();
  fresh.enterCampaign(campaign.id);
  assert.equal(fresh.pages.get(other.id).parentId, party.id);
  assert.equal(defaultType(fresh, fresh.pages.get(party.id)), "core.item");
  assert.ok(
    !fresh.docs
      .get(campaign.id)
      .content.some((n) => n.attrs.objectId === party.id),
  );
  assert.equal(matchesFor(fresh, "hero", true).length, 2);
});
test("new scenes contain a reusable board and notes without a roster", () => {
  const w = new Workspace();
  const scene = w.create("table.scene", "Anchored Rock", null);
  const doc = w.docs.get(scene.id);
  assert.equal(section(doc, "Board").body[0].attrs.boardId, scene.boardId);
  assert.equal(section(doc, "Notes").body[0].type, "paragraph");
  assert.equal(w.list.length, 1);
});
test("palette searches the active campaign, ranks titles and deduplicates body text", () => {
  const w = new Workspace();
  const root = w.createCampaign("A", false);
  const other = w.createCampaign("B", false);
  w.create("core.pc", "Hidden Steven", other.id);
  w.enterCampaign(root.id);
  const note = w.create("core.page", "Steven", root.id);
  const npc = w.create("core.npc", "Captain Steven", root.id);
  w.docs
    .get(npc.id)
    .content.push(block("paragraph", "dragon"), block("paragraph", "dragon"));
  assert.deepEqual(
    matchesFor(w, "Steven", false).map((x) => x.page),
    [note, npc],
  );
  assert.deepEqual(
    matchesFor(w, "Steven", true).map((x) => x.page),
    [npc],
  );
  assert.equal(matchesFor(w, "dragon", true).length, 1);
  assert.ok(matchesFor(w, "dragon", true)[0].blockId);
});
test("commands discover custom types, respect disabled packages and wait to roll", () => {
  const w = new Workspace();
  const template = {
    id: "custom.kingdom",
    name: "Kingdom",
    doc: { type: "doc", content: [block("paragraph")] },
    fields: [],
  };
  w.schema.templates.push(template);
  install(template);
  const calls = [];
  const query = (q) =>
    commandsFor(
      w,
      q,
      (id) => calls.push(id),
      (expr) => calls.push(expr),
    );
  assert.equal(query("item")[0].label, "Create New Item");
  assert.equal(query("kingdom")[0].label, "Create New Kingdom");
  assert.equal(query("3d20")[0].label, "Roll 3d20");
  assert.equal(query("Roll 2d6 + 1")[0].label, "Roll 2d6+1");
  assert.equal(query("101d20")[0].label, "Check dice expression");
  assert.deepEqual(calls, []);
  query("kingdom")[0].run();
  query("3d20")[0].run();
  query("roll 2d6 + 1")[0].run();
  assert.deepEqual(calls, [template.id, "3d20", "2d6 + 1"]);
  w.layout.disabled = { "": ["gummer.tabletop"] };
  assert.equal(query("scene").length, 0);
});
test("protection only prompts for lost bindings and unlock persists per page", async () => {
  const w = await workspace();
  const hero = w.create("core.pc", "Steven", null);
  const doc = w.docs.get(hero.id);
  const candidate = structuredClone(doc);
  const spec = definition(hero).sheet;
  cell(candidate, "State", "Current Health").content[0].text = "7";
  candidate.content.push(
    block("heading", "Unrelated", { level: 2 }),
    block("paragraph", "Text"),
  );
  assert.equal(lostBinding(doc, candidate, spec), undefined);
  table(candidate, "State").content[0].content[0].content[0].content[0].text =
    "Vitality";
  const lost = lostBinding(doc, candidate, spec);
  assert.match(lost, /Current Health/);
  assert.equal(await allowCustomization(hero, lost, () => false), false);
  assert.ok(!hero.templateUnlocked);
  assert.equal(
    await allowCustomization(
      hero,
      lost,
      async () => true,
      () => false,
    ),
    false,
  );
  assert.ok(
    !hero.templateUnlocked,
    "stale approval must not unlock a replaced document",
  );
  assert.equal(await allowCustomization(hero, lost, () => true), true);
  w.commit(hero);
  await w.flush();
  const restored = new Workspace();
  await restored.open();
  assert.equal(
    await allowCustomization(restored.pages.get(hero.id), lost, () =>
      assert.fail(),
    ),
    true,
  );
  const another = restored.create("core.pc", "McGummer", null);
  assert.ok(!another.templateUnlocked);
  const renamed = structuredClone(doc);
  section(renamed, "Attributes").heading.content[0].text = "Talents";
  assert.match(lostBinding(doc, renamed, spec), /Attributes/);
});
