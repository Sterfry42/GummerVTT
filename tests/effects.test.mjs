import test from "node:test";
import assert from "node:assert/strict";
import { throwsFor } from "../src/effects.ts";
import { execute } from "../src/actions.ts";
import { packages } from "../src/packages/registry.ts";
import { rankCommands } from "../src/palette.ts";
import { searchIndex } from "../src/searchTerms.ts";

test("aliases respect words, enabled packages, literal ranking and permissions", () => {
  const actions = ["Roll STR save", "Strength", "Secret strength"].map(
    (label, i) => ({ label, run() {}, permitted: () => i !== 2 }),
  );
  assert.deepEqual(
    rankCommands(actions, "strength").map((c) => c.label),
    ["Strength", "Roll STR save"],
  );
  assert.equal(
    rankCommands(actions, "strength saving throw")[0].label,
    "Roll STR save",
  );
  assert.equal(searchIndex("strength")("structure"), -1);
  assert.equal(searchIndex("HP")("max hit points"), 4);
  assert.equal(searchIndex("health")("HP"), 0);
  packages.set("sample", {
    id: "sample",
    searchAliases: [["exppts", "experience"]],
  });
  try {
    assert.equal(
      searchIndex("exppts", { enabled: () => true })("experience"),
      0,
    );
    assert.equal(
      searchIndex("exppts", { enabled: () => false })("experience"),
      -1,
    );
  } finally {
    packages.delete("sample");
  }
});

test("a fire cone keeps its actual footprint, mixed damage is one throw, unknown targets roll", () => {
  const token = { id: "caster", x: 0, y: 0 },
    other = { id: "other", x: 10, y: 0 };
  const board = { id: "map", grid: { step: 10 }, tokens: [token, other] };
  packages.set("sample", {
    id: "sample",
    misses: (v) => v === "Miss",
    actions: () => [
      {
        id: "blast",
        target: "area",
        area: { shape: "cone", origin: "caster", size: 3 },
        plan: () => ({
          steps: [
            { role: "attack", expr: "1d20" },
            { role: "damage", expr: "3d6+2" },
            { role: "damage", expr: "1d10", effect: "fire" },
          ],
        }),
      },
    ],
  });
  try {
    const { card } = execute(
      { actor: { id: "a" }, token, board, enabled: (id) => id === "sample" },
      {
        action: "sample:blast",
        targets: ["other"],
        config: {},
        point: { x: 10, y: 0 },
      },
      () => 0,
    );
    assert.deepEqual(card.flare.vertices, [
      { x: 0, y: 0 },
      { x: 30, y: -15 },
      { x: 30, y: 15 },
    ]);
    const groups = throwsFor(card.lines);
    assert.deepEqual(
      groups.map((g) => g.map((d) => d.sides)),
      [[20], [6, 6, 6, 10]],
    );
    assert.deepEqual(
      groups[1].map((d) => d.effect),
      [undefined, undefined, undefined, "fire"],
    );
  } finally {
    packages.delete("sample");
  }
});
