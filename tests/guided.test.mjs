import test from "node:test";
import assert from "node:assert/strict";
import { affected } from "../src/areas.ts";
import {
  capacities,
  applySlots,
  skillPlan,
  readPicks,
  writePicks,
} from "../src/packages/advancement.ts";
import { slots, bonus } from "../src/packages/pc.ts";
import { Workspace } from "../src/storage.ts";
import { link } from "../src/membership.ts";
import { readSheet } from "../src/sections.ts";
import { setRecords } from "../src/packages/fiveActions.ts";
import { composition, prefix } from "../src/packages/components.ts";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import "../src/packages/revised.ts";
const rows = JSON.parse(
  gunzipSync(
    Buffer.from(readFileSync("src/packages/revised.txt", "utf8"), "base64"),
  ),
);
setRecords(rows);
test("full, half and pact progression with spent resources and freeform notes", () => {
  assert.deepEqual(capacities("full", 9).slice(0, 5), [4, 3, 3, 3, 1]);
  assert.deepEqual(capacities("half", 5), capacities("full", 3));
  assert.deepEqual(capacities("pact", 7).slice(0, 5), [0, 0, 0, 2, 0]);
  assert(!capacities("none", 1).some(Boolean));
  const pc = { properties: { "five.slots": "Do not remove" } };
  applySlots(pc, capacities("full", 1));
  const pool = slots(pc);
  pool.counts[0][0]--;
  pool.store();
  applySlots(pc, capacities("full", 3));
  assert.deepEqual(slots(pc).counts.slice(0, 2), [
    [3, 4],
    [2, 2],
  ]);
  assert.match(pc.properties["five.slots"], /^Do not remove/);
});
test("guided Wizard choices and expertise round trip through ordinary Notebook cells", () => {
  const w = new Workspace(),
    pc = w.create("five.pc", "Rowan", null),
    doc = w.docs.get(pc.id);
  for (const [name, kind] of [
    ["Wizard", "class"],
    ["Sage", "background"],
  ])
    link(
      pc.database,
      prefix + rows.find((r) => r.name === name && r.kind === kind).id,
      { "local.level": 2 },
    );
  const read = () => readSheet(w, pc);
  const rules = composition(read()).rules,
    plan = skillPlan(rules, {}, new Set());
  const skill = plan.find((c) => c.name === "Skill Proficiencies"),
    expert = plan.find((c) => c.mode === "expertise");
  assert(!skill.eligible.includes("Arcana"));
  const picks = {
    [skill.id]: ["Investigation", "Medicine"],
    [expert.id]: ["Investigation"],
  };
  writePicks(doc, picks);
  assert.deepEqual({ ...readPicks(doc) }, picks);
  const hero = read();
  assert.equal(bonus(hero, "int", "Investigation") - bonus(hero, "int"), 4);
  pc.database.entries[0].values["local.level"] = 1;
  const lower = read();
  assert.equal(bonus(lower, "int", "Investigation") - bonus(lower, "int"), 2);
  assert.deepEqual({ ...readPicks(doc) }, picks);
  assert(
    rows
      .find((r) => r.name === "Cone of Cold" && r.kind === "spell")
      .fields.classes.includes("Wizard"),
  );
});
test("template hit tests include exact boundaries on an unsnapped board", () => {
  const [o, a, b, c, d] = [
    [0, 0],
    [100, 50],
    [100, 51],
    [100, 0],
    [-30, 0],
  ].map(([x, y], id) => ({ x, y, id: String(id), size: 2 }));
  const board = { tokens: [o, a, b, c, d], grid: { step: 10, snap: false } };
  const ids = (shape, origin = "caster", point = c) =>
    affected(board, { shape, size: 10, origin }, point, o).map((t) => t.id);
  assert.deepEqual(ids("cone"), ["1", "3"]);
  assert.deepEqual(ids("line"), ["3"]);
  assert.deepEqual(ids("cube"), ["1", "3"]);
  assert.deepEqual(ids("square", "point"), ["1", "3"]);
  assert.deepEqual(ids("circle"), ["0", "3", "4"]);
  assert.deepEqual(ids("cone", "caster", d), ["4"]);
});
test("a guided player character passes owner onboarding with spell and class references", async () => {
  const { prepare, access } = await import("../server/world.mjs"),
    { patch } = await import("../server/workspace.mjs");
  const home = new Workspace(),
    root = home.create("core.campaign", "Party", null),
    world = prepare(home.campaignSnapshot(root.id));
  const temp = new Workspace(),
    pc = temp.create("five.pc", "Rowan", null);
  const player = { role: "player", id: "guest" };
  for (const [name, kind, values] of [
    ["Wizard", "class", { "local.level": 3 }],
    ["Fire Bolt", "spell", { "local.prepared": true }],
  ])
    link(
      pc.database,
      prefix + rows.find((r) => r.name === name && r.kind === kind).id,
      values,
    );
  writePicks(temp.docs.get(pc.id), {
    "Wizard · Skill Proficiencies": ["Arcana", "Investigation"],
  });
  patch(world, player, {
    onboarding: true,
    pages: temp.list.map((p) => ({
      key: p.id,
      page: p,
      doc: temp.docs.get(p.id),
      base: null,
    })),
  });
  const created = world.pages.find((p) => p.id === pc.id);
  assert.equal(access(world, player, created), "owner");
  assert.equal(created.database.entries.length, 2);
});
