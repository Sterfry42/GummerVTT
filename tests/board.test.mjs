import { test } from "node:test";
import assert from "node:assert/strict";
import { Board, newBoard, parseBoard } from "../src/model.ts";

test("blank boards need no notebook, scene or character", () => {
  const b = new Board(newBoard());
  const t = b.add({ x: -8, y: 44 });
  assert.equal(b.find(t.id), t);
  assert.deepEqual([t.x, t.y], [-40, 40]);
  b.remove(t.id);
  assert.equal(b.data.tokens.length, 0);
});
test("offset grids snap odd and even footprints and permit a free move", () => {
  const b = new Board(newBoard());
  Object.assign(b.data.grid, { step: 60, offsetX: 10, offsetY: -8 });
  const p = { x: 14, y: 4 };
  const t = b.add(p);
  assert.deepEqual([t.x, t.y], [40, 22]);
  t.size = 2;
  b.place(t, p);
  assert.deepEqual([t.x, t.y], [10, -8]);
  b.place(t, p, true);
  assert.deepEqual([t.x, t.y], [14, 4]);
});
test("duplicate keeps art and has an independent identity", () => {
  const b = new Board(newBoard(true));
  const src = b.data.tokens[0],
    copy = b.add(src, src);
  assert.notEqual(src.id, copy.id);
  assert.notEqual(src.x, copy.x);
  b.remove(src.id);
  assert.equal(b.find(copy.id).art, src.art);
});
test("flipping changes only the saved placement", () => {
  const board = new Board(newBoard(true));
  const original = board.data.tokens[0];
  const copy = board.add(original, original);
  copy.flipped = true;
  const saved = parseBoard(JSON.stringify(board.data));
  assert.equal(saved.tokens.find((t) => t.id === copy.id).flipped, true);
  assert.equal(original.flipped, undefined);
  assert.equal(copy.art, original.art);
});
test("save round trip preserves stable references", () => {
  const data = newBoard(true);
  assert.deepEqual(parseBoard(JSON.stringify(data)), data);
});
test("reject corrupt grids, duplicate identities and external images", () => {
  for (const corrupt of [
    (b) => (b.grid.step = 0),
    (b) => b.tokens.push(b.tokens[0]),
    (b) => (b.background = "https://example.com/map.png"),
    (b) => (b.tokens[0].size = -1),
    (b) => (b.tokens[0].flipped = "yes"),
  ]) {
    const data = newBoard(true);
    corrupt(data);
    assert.throws(() => parseBoard(JSON.stringify(data)));
  }
});
