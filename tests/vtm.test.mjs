import { test } from "node:test";
import assert from "node:assert/strict";
import { Workspace } from "../src/storage.ts";
import { readSheet, writeSheet } from "../src/sections.ts";
import {
  attributes,
  distribute,
  clans,
  attributePattern,
  skills,
  patterns,
  creationErrors,
  resolve,
  tracks,
  key,
  vampire,
  v5,
  testV5,
  pool,
} from "../src/packages/vtm.ts";
import { apply, prepare, project } from "../server/world.mjs";
import { patch } from "../server/workspace.mjs";
import { creationTypes } from "../src/catalog.ts";
function build() {
  const w = new Workspace(),
    pc = w.create(vampire, "Morgan", null);
  const data = readSheet(w, pc),
    f = data.properties;
  attributes.forEach((n, i) => (f[key(n)] = [4, 3, 3, 3, 2, 2, 2, 2, 1][i]));
  f[key("Clan")] = "Brujah";
  f[key("Celerity")] = 2;
  f[key("Potence")] = 1;
  f[key("Stealth")] = 2;
  writeSheet(w, pc, data);
  return { w, pc, data, f };
}
const request = {
  kind: "pool",
  first: "Dexterity",
  second: "Stealth",
  difficulty: 2,
  modifier: 0,
};
test("V5 document round trip, derived tracks and package switch", () => {
  const { w, pc, f } = build();
  assert.deepEqual(readSheet(w, pc).properties, f);
  assert.deepEqual(tracks(f), { Health: 6, Willpower: 3 });
  assert.equal(f[key("Humanity")], 7);
  assert.ok(w.notesFor(pc));
  assert.ok(creationTypes(w).some(([id]) => id === vampire));
  w.layout.disabled = { "": [v5] };
  assert.ok(!creationTypes(w).some(([id]) => id === vampire));
});
test("Validate all skill distributions, Attribute counts and in-clan 2+1", () => {
  const { f } = build();
  for (const [style, pattern] of Object.entries(patterns)) {
    const values = pattern.flatMap((n, i) => Array(n).fill(i + 1));
    skills.forEach((n, i) => (f[key(n)] = values[i] ?? 0));
    assert.deepEqual(creationErrors(f, style), []);
    f[key("Clan")] = "Gangrel";
    assert.deepEqual(creationErrors(f, style), ["Disciplines"]);
    f[key("Clan")] = "Brujah";
  }
  f[key("Stamina")] = 5;
  f[key("Technology")] = 5;
  assert.deepEqual(creationErrors(f, "Jack of all trades"), [
    "Attributes",
    "Skills",
  ]);
});
test("Hunger replaces dice, successes and critical pairs respect difficulty", () => {
  const { f } = build();
  assert.deepEqual(pool(f, request), { count: 5, hunger: 1, difficulty: 2 });
  f[key("Hunger")] = 5;
  assert.equal(pool(f, { ...request, modifier: -3 }).hunger, 2);
  assert.throws(() => pool(f, { ...request, modifier: -5 }));
  assert.throws(() => pool(f, { ...request, first: "Humanity" }));
  assert.deepEqual(resolve([10, 10, 10, 10], 1, 8), {
    total: 8,
    outcome: "Messy critical",
  });
  assert.equal(resolve([10, 10, 1], 1, 3).outcome, "Critical win");
  assert.equal(resolve([1, 6, 10], 1, 3).outcome, "Failure");
  assert.equal(resolve([10, 10, 1], 1, 5).outcome, "Bestial failure");
  assert.equal(resolve([6, 1], 1, 1).outcome, "Success");
  assert.equal(resolve([10, 10], 0, 4).outcome, "Critical win");
});
test("Rouse success leaves Hunger alone, failure increments, voluntary checks stop at five", () => {
  const { data, f } = build();
  const check = (sample) => testV5(data, { kind: "rouse" }, () => sample);
  assert.equal(check(0.5).changed, false);
  assert.equal(f[key("Hunger")], 1);
  assert.equal(check(0.49).changed, true);
  assert.equal(f[key("Hunger")], 2);
  f[key("Hunger")] = 5;
  assert.throws(() => check(0), /Hunger 5/);
});
test("Hosted onboarding, ownership, visibility, server rolls and saved Hunger", (t) => {
  const base = new Workspace(),
    root = base.createCampaign("Night");
  const world = prepare(base.campaignSnapshot(root.id));
  const { w, pc } = build();
  const player = { id: "player", role: "player" },
    other = { id: "another", role: "player" };
  const join = {
    onboarding: true,
    pages: w.list.map((page) => ({
      key: page.id,
      page,
      doc: w.docs.get(page.id),
      base: null,
    })),
  };
  assert.throws(() =>
    patch({ ...structuredClone(world), disabled: [v5] }, player, join),
  );
  patch(world, player, join);
  const act = (u, v5) =>
    apply(world, u, { op: "roll", actor: pc.id, v5, audience: "self" }, [
      player,
      other,
    ]);
  assert.throws(() => act(other, request));
  act(player, { ...request, count: 100, hunger: 0 });
  const result = project(world, player).feed.at(-1);
  assert.equal(result.roll.values.length, 5);
  assert.equal(result.hungerDice, 1);
  assert.equal(project(world, other).feed.length, 0);
  t.mock.method(Math, "random", () => 0);
  act(player, { kind: "rouse" });
  const saved = readSheet(
    { docs: new Map(world.documents) },
    world.pages.find((p) => p.id === pc.id),
  );
  assert.equal(saved.properties[key("Hunger")], 2);
  world.disabled = [v5];
  assert.throws(() => act(player, request));
});

test("The Count can repair overallocated ratings while preserving priorities and notes", () => {
  const f = {
    [key("Clan")]: "Nosferatu",
    [key("Concept")]: "The Count from the Street",
  };
  attributes.forEach((n, i) => (f[key(n)] = [3, 2, 3, 2, 4, 2, 2, 3, 4][i]));
  skills.forEach((n) => (f[key(n)] = 4));
  clans.Nosferatu.forEach((n) => (f[key(n)] = 2));
  assert.deepEqual(creationErrors(f, "Balanced"), [
    "Attributes",
    "Skills",
    "Disciplines",
  ]);
  for (const [style, pattern] of Object.entries(patterns)) {
    const repaired = {
      ...f,
      ...distribute(f, attributes, attributePattern),
      ...distribute(f, skills, pattern),
      ...distribute(f, clans.Nosferatu, [1, 1]),
    };
    assert.deepEqual(creationErrors(repaired, style), []);
    assert.equal(repaired[key("Manipulation")], 4);
    assert.equal(repaired[key("Concept")], f[key("Concept")]);
    assert.equal(f[key("Resolve")], 4);
  }
});
