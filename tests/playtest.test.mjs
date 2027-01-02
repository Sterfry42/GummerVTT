import test from "node:test";
import assert from "node:assert/strict";
import { apply, project } from "../server/world.mjs";
import { Board, newBoard, parseBoard } from "../src/model.ts";
import { editInk, inSight, sightPolygon } from "../src/layers.ts";
import {
  selectable,
  category,
  featAvailable,
  spellPicks,
} from "../src/packages/choices.ts";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
const player = { role: "player", id: "alex" };
function world(b) {
  return {
    boards: [[b.id, b]],
    pages: [
      { id: "scene", boardId: b.id, title: "Dungeon", typeId: "table.scene" },
    ],
    documents: [],
    acl: [],
    controls: [],
    present: b.id,
    feed: [],
  };
}
const a = { x: 0, y: 0 },
  b = { x: 10, y: 10 },
  eye = { x: -5, y: 5 },
  target = { x: 5, y: 5 };
test("doors open sight, fog overrides sight and manual reveal respects walls", () => {
  const wall = { a, b: { x: 0, y: 10 }, door: true },
    data = { walls: [wall] };
  assert(!inSight(data, [eye], target));
  assert(!inSight(data, [], target));
  assert(inSight(data, [eye], { x: 5, y: 20 }));
  assert(sightPolygon(eye, [wall], 100).some((p) => p.x === 0 && p.y === 5));
  wall.open = true;
  assert(inSight(data, [eye], target));
  data.fog = [{ a: b, b: a, reveal: false }];
  assert(!inSight(data, [eye], target));
  data.fog.push({ a, b, reveal: true });
  assert(inSight(data, [eye], target));
  wall.open = false;
  assert(!inSight(data, [eye], target));
});
test("host projects token visibility from controlled pieces and keeps GM view", () => {
  const board = new Board(newBoard()),
    w = world(board.data),
    t = board.add(eye),
    enemy = board.add(target);
  Object.assign(t, eye);
  Object.assign(enemy, target);
  w.controls.push({ token: t.id, user: player.id, board: board.data.id });
  board.data.walls = [{ a, b: { x: 0, y: 10 } }];
  const ids = (u) => project(w, u).boards[0][1].tokens.map((t) => t.id);
  assert.deepEqual(ids(player), [t.id]);
  assert.equal(ids({ role: "gm" }).length, 2);
  t.x = 3;
  assert.equal(ids(player).length, 2);
});
test("host assigns stroke authors and enforces ownership, visibility, limits and lock", () => {
  const scene = newBoard(),
    w = world(scene);
  const stroke = {
    id: "line",
    owner: "spoof",
    width: 5,
    color: "#abcdef",
    points: [a, b],
  };
  const edit = (edit, user = player) =>
    apply(w, user, { op: "ink", board: scene.id, edit }, []);
  edit({ add: stroke });
  assert.equal(scene.ink[0].owner, player.id);
  edit({ remove: "line" }, { role: "player", id: "other" });
  assert.equal(scene.ink.length, 1);
  assert.throws(() => edit({ clear: true }, { role: "spectator" }));
  assert.throws(() =>
    edit({ add: { ...stroke, id: "b", points: [{ x: 0, y: Infinity }] } }),
  );
  scene.lockedInk = true;
  assert.throws(() => edit({ clear: true }));
  scene.lockedInk = false;
  edit({ clear: true });
  assert.equal(scene.ink.length, 0);
  w.present = null;
  assert.throws(() => edit({ add: stroke }));
  assert(
    !editInk(scene, { add: { ...stroke, points: Array(2049).fill(a) } }, "me"),
  );
  assert.throws(() => parseBoard(JSON.stringify({ ...scene, fog: [{}] })));
});
test("temporary grid inversion leaves scene preference untouched", () => {
  const board = new Board(newBoard()),
    t = board.add(a);
  for (const snap of [true, false]) {
    board.data.grid.snap = snap;
    board.place(t, b, false, true);
    assert.equal(t.x === 10, snap);
    assert.equal(board.data.grid.snap, snap);
  }
});
test("5e selection separates granted and intrinsic abilities from inventory and feats", () => {
  const rows = JSON.parse(
    gunzipSync(
      Buffer.from(readFileSync("src/packages/revised.txt", "utf8"), "base64"),
    ),
  );
  for (const name of ["Extra Attack", "Unarmed Strike", "Rage"])
    assert(rows.filter((r) => r.name === name).every((r) => !selectable(r)));
  assert.equal(category(rows.find((r) => r.name === "Alert")), "Origin");
  assert(selectable(rows.find((r) => r.name === "Handaxe")));
});
test("visible token artwork travels without the linked sheet, GM sections or hidden token", () => {
  const board = new Board(newBoard()),
    w = world(board.data),
    t = board.add(a);
  const image = () => ({
    type: "image",
    attrs: { src: "asset:" + crypto.randomUUID() },
  });
  const portrait = image(),
    token = image(),
    secret = image();
  const heading = (text) => ({
    type: "heading",
    attrs: { level: 2 },
    content: [{ type: "text", text }],
  });
  const doc = {
    type: "doc",
    content: [
      heading("Portrait"),
      portrait,
      heading("Token"),
      { type: "gmSection", content: [secret] },
    ],
  };
  w.pages.push({
    id: "pc",
    title: "Private notes",
    typeId: "five.pc",
    properties: {},
  });
  w.documents.push(["pc", doc]);
  t.target = { objectId: "pc" };
  const view = () => project(w, player);
  assert.equal(view().boards[0][1].tokens[0].art, portrait.attrs.src);
  doc.content.push(token);
  const snapshot = view();
  assert.equal(snapshot.boards[0][1].tokens[0].art, token.attrs.src);
  assert(!snapshot.boards[0][1].tokens[0].target);
  for (const value of [portrait.attrs.src, secret.attrs.src, "Private notes"])
    assert(!JSON.stringify(snapshot).includes(value));
  t.hidden = true;
  assert(!JSON.stringify(view()).includes(token.attrs.src));
});
test("revised wizard spellbook allowances and feat prerequisites", () => {
  const rows = JSON.parse(
    gunzipSync(
      Buffer.from(readFileSync("src/packages/revised.txt", "utf8"), "base64"),
    ),
  );
  const wizard = rows.find((r) => r.name === "Wizard");
  assert.equal(spellPicks(wizard, 1, 0, 0), 6);
  assert.equal(spellPicks(wizard, 3, 0, 0), 10);
  assert.equal(spellPicks(wizard, 2, 1, 12), 14);
  const boon = rows.find((r) => r.name === "Boon of Fate"),
    style = rows.find((r) => r.name === "Archery");
  assert(!featAvailable(boon, 18, true));
  assert(featAvailable(boon, 19, false));
  assert(!featAvailable(style, 1, false));
  assert(featAvailable(style, 1, true));
});
