import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { leaves, menuRows, executable } from "../src/commands.ts";
import { rankCommands } from "../src/palette.ts";

const command = (id, props = {}) => ({ id, label: id, run() {}, ...props });
test("context menus allocate seven rows including overflow and stop at the second level", () => {
  const children = Array.from({ length: 10 }, (_, i) => command(String(i)));
  children[0].children = [command("nested")];
  const root = menuRows([command("parent", { children }), ...children]);
  assert.equal(root.length, 7);
  assert.equal(root.at(-1).label, "More…");
  const second = menuRows(root[0].children, 2);
  assert.equal(second.length, 7);
  assert.ok(second.every((a) => !a.children));
  assert.equal(leaves([root[0]]).length, 10);
  assert.equal(menuRows(children.slice(0, 7)).at(-1).id, "6");
});
test("a child cannot execute after its parent loses permission", () => {
  let allowed = true,
    calls = 0;
  const actions = [
    command("item", {
      permitted: () => allowed,
      children: [command("give", { run: () => calls++ })],
    }),
  ];
  const [give] = leaves(actions);
  give.run();
  allowed = false;
  give.run();
  assert.equal(calls, 1);
  assert.deepEqual(rankCommands(actions, "give"), []);
});
test("palette ranks context, respects search intent, and distinguishes token instances", () => {
  const actions = [
    command("roll", { aliases: ["throw"] }),
    command("heal", { rank: 2 }),
    command("scene", { rank: 3 }),
    command("sheet", { rank: 1, token: { id: "a" } }),
    command("sheet", { rank: 1, token: { id: "b" } }),
    command("fire", { rank: 0, contextLabel: "Elara → Wolf" }),
    command("ice", { rank: 0, priority: 10, keywords: ["freeze"] }),
    command("ice", { rank: 0 }),
    command("bow", { warning: "Outside range" }),
    command("sword", { disabled: "No hands free" }),
    command("hidden", { permitted: () => false }),
  ];
  const ids = (q) => rankCommands(actions, q).map((c) => c.id);
  assert.deepEqual(ids(""), [
    "ice",
    "fire",
    "sheet",
    "sheet",
    "heal",
    "scene",
    "roll",
  ]);
  assert.deepEqual(ids("throw"), ["roll"]);
  assert.deepEqual(ids("freeze"), ["ice"]);
  assert.deepEqual(ids("fire wolf"), ["fire"]);
  assert.deepEqual(ids("hidden"), []);
  assert.ok(executable(rankCommands(actions, "bow")[0]));
  assert.ok(!executable(rankCommands(actions, "sword")[0]));
  assert.deepEqual(ids("sword"), ["sword"]);
  assert.deepEqual(
    rankCommands(
      [command("cast fire", { rank: 0 }), command("fire")],
      "fire",
    ).map((a) => a.label),
    ["fire", "cast fire"],
  );
});
test("no browser prompts, legacy acting HUD or board target locks", () => {
  for (const file of readdirSync("src", { recursive: true }).filter((f) =>
    /\.(ts|css)$/.test(f),
  )) {
    const src = readFileSync("src/" + file, "utf8");
    assert.doesNotMatch(
      src,
      /\b(?:alert|prompt|confirm)\s*\(|actorHud|table\.targets\b/,
      file,
    );
  }
});
