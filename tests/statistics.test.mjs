import "../src/packages/revised.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Workspace } from "../src/storage.ts";
import { statistics, blocks } from "../src/statistics.ts";
import { link, transfer, upgrade } from "../src/membership.ts";
import { queryRows } from "../src/catalog.ts";
import { block, clonePages } from "../src/packages/registry.ts";
function setup() {
  const w = new Workspace(),
    root = w.create("core.campaign", "Test", null);
  w.scope = root.id;
  const pc = w.create("five.pc", "A", root.id),
    item = w.create("five.item", "Amulet", pc.id);
  const entry = link(pc.database, item.id, {
    "local.equipped": true,
    "local.quantity": 3,
  });
  const bonus = block("statistics", "", {
    rows: [
      { id: "a", name: " health ", base: 2 },
      { id: "b", name: "Strength  Saving throw", base: 1 },
    ],
    sources: [],
  });
  w.docs.get(item.id).content.push(bonus);
  const total = block("statistics", "", {
    rows: [
      { id: "a", name: "Health", base: 10 },
      { id: "b", name: "Strength Saving Throw", base: 3 },
      { id: "c", name: "HP", base: 0 },
    ],
    sources: [{ page: pc.id, condition: "local.equipped" }],
  });
  w.docs.get(pc.id).content.push(total);
  const read = () => statistics(w, total.attrs);
  const values = () => [...read().results.values()].map((c) => c.value);
  return { w, pc, item, entry, total, bonus, read, values };
}
test("Statistics match normalized names, preserve zero, ignore visual views and track equipped entries", () => {
  const { w, pc, item, entry, total, bonus, read, values } = setup();
  assert.deepEqual(values(), [12, 4, 0]);
  assert.equal(
    [...read().results.values()][0].contributions[1].source,
    item.id,
  );
  pc.database.views = [];
  total.attrs.sources.push({ ...total.attrs.sources[0] });
  assert.deepEqual(values(), [12, 4, 0]);
  entry.values["local.equipped"] = false;
  assert.deepEqual(values(), [10, 3, 0]);
  entry.values["local.equipped"] = true;
  bonus.attrs.rows[0].base = -2;
  total.attrs.sources[0].quantity = true;
  assert.deepEqual(values(), [4, 6, 0]);
  w.referencePages = new Set([pc.id]);
  assert.deepEqual(values(), [10, 3, 0]);
  assert.ok(read().warnings.length);
});
test("Statistics aggregate multiple memberships and remap explicit source blocks", () => {
  const { w, pc, item, total, bonus, values, read } = setup();
  const extra = w.create("core.item", "Charm", pc.id);
  w.docs
    .get(extra.id)
    .content.push(
      block("statistics", "", {
        rows: [{ id: "r", name: "Health", base: 4 }],
        sources: [],
      }),
    );
  total.attrs.sources.push({ page: extra.id });
  for (const [operation, value] of Object.entries({
    sum: 16,
    count: 12,
    min: 12,
    max: 14,
    average: 13,
  })) {
    total.attrs.rows[0].operation = operation;
    assert.equal(values()[0], value);
  }
  total.attrs.sources = [{ page: item.id, block: bonus.attrs.id }];
  const [a, b] = clonePages([pc, item], w.docs);
  assert.deepEqual(blocks(a.doc).at(-1).sources, [
    { page: b.page.id, block: blocks(b.doc)[0].id },
  ]);
  bonus.attrs.sources = [{ page: pc.id, block: total.attrs.id }];
  assert.match(read().warnings.join(), /Circular/);
});
test("Moving a definition preserves inventory and quantity transfers are atomic", () => {
  const { w, pc, item, entry } = setup();
  const db = w.create("core.database", "Items", w.scope);
  item.parentId = db.id;
  assert.equal(queryRows(w, db, db.database.views[0])[0].page, item);
  assert.equal(pc.database.entries[0], entry);
  const other = w.create("five.pc", "B", w.scope);
  const give = (n) => transfer(pc.database, other.database, entry, n);
  for (const n of [-1, 0, 1.2, 4, NaN]) assert.equal(give(n), false);
  assert.equal(other.database.entries.length, 0);
  assert.equal(give(1), true);
  assert.equal(entry.values["local.quantity"], 2);
  assert.equal(other.database.entries[0].values["local.equipped"], false);
  assert.equal(give(2), true);
  assert.equal(give(2), false);
  assert.equal(pc.database.entries.length, 0);
  assert.equal(w.pages.get(item.id), item);
});
test("unsupported membership lists fail without discarding sources", () => {
  const db = { members: ["old"], views: [] };
  assert.throws(() => upgrade(db), /Unsupported database/);
  assert.deepEqual(db.members, ["old"]);
});
import {prepare, project} from "../server/world.mjs"
import {patch} from "../server/workspace.mjs"
test("hosted statistics redact revoked sources, preserve them on unrelated edits and reject forged links",()=>{
 const {w,pc,item,total}=setup()
 total.attrs.sources=[{page:item.id}]
 const world=prepare(w.campaignSnapshot(w.scope)), user={id:"tester",role:"player"}
 world.acl.push({page:pc.id,user:user.id,right:"owner"},{page:item.id,user:user.id,right:"none"})
 function edit(change){
 const state=structuredClone(project(world,user))
 const page=state.pages.find(p=>p.id===pc.id)
 const doc=new Map(state.documents).get(pc.id)
 const stats=blocks(doc).at(-1)
 assert.notEqual(stats.sources[0].page,item.id)
 change(stats)
 patch(world,user,{pages:[{key:pc.id,base:page.revision,page,doc}]})
 }
 edit(t=>t.rows[0].base=11)
 assert.equal(blocks(new Map(world.documents).get(pc.id)).at(-1).sources[0].page,item.id)
 assert.throws(()=>edit(t=>t.sources.push({page:item.id})),/source unavailable/)
 assert.throws(()=>edit(t=>t.rows[0].base="bad"),/Invalid statistics/)
})
test("designated collections survive view changes, package metrics and stat columns use live values",()=>{
 const {w,pc,item}=setup()
 const inventory=pc.database.views.find(v=>v.id==="inventory")
 inventory.name="Carried";inventory.rules=[];inventory.columns=["stat.Health"]
 const spell=w.create("five.spell","Spell",pc.id)
 link(pc.database,spell.id)
 const rows=queryRows(w,pc,inventory)
 assert.deepEqual(rows.map(m=>m.page.id),[item.id])
 assert.equal(rows[0].projected.properties["stat.Health"],2)
 const table=blocks(w.docs.get(pc.id))[0]
 const proficiency=table.rows.find(r=>r.metric==="Proficiency")
 proficiency.name="Training"
 assert.equal(statistics(w,table,pc).results.get(proficiency).value,2)
})
