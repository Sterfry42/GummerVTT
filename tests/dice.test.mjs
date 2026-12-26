import { test } from "node:test";
import assert from "node:assert/strict";
import { roll, rollMode } from "../src/dice.ts";
test("dice retain faces and apply a signed modifier once", () => {
  assert.deepEqual(
    roll("2D6 + 3", () => 0),
    { label: "2d6+3", values: [1, 1], total: 5 },
  );
  assert.equal(roll("d100-2", () => 0.99999).total, 98);
  assert.equal(roll("100d1000", () => 0.99999).total, 100000);
});
test("advantage and disadvantage preserve both faces and apply the bonus once", () => {
  for (const mode of [1, -1]) {
    const values = [0.05, 0.95];
    const r = rollMode("d20-3", mode, () => values.shift());
    assert.deepEqual(r.values, [2, 20]);
    assert.equal(r.total, mode === 1 ? 17 : -1);
    assert.equal(r.label, mode === 1 ? "1d20-3 ADV" : "1d20-3 DIS");
  }
  assert.throws(() => rollMode("2d20", 1));
  assert.throws(() => rollMode("d6", -1));
});
test("invalid dice never roll", () => {
  for (const s of [
    "d1",
    "0d4",
    "d0",
    "101d6",
    "d1001",
    "-d6",
    "2d6+",
    "2d6;alert()",
    "",
  ])
    assert.throws(() => roll(s), /Try|Use/);
});
