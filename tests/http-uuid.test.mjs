import test from "node:test";
import assert from "node:assert/strict";
import { uid } from "../src/packages/registry.ts";
import { newBoard } from "../src/model.ts";

test("board creation and IDs work on HTTP without crypto.randomUUID", () => {
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  try {
    assert.ok(newBoard(true));
    assert.match(uid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    delete crypto.randomUUID;
  }
});
