import { test } from "node:test";
import assert from "node:assert/strict";
import { Workspace } from "../src/storage.ts";
import { register } from "../src/packages/registry.ts";
import { resolve, shortcut, reference } from "../src/commands.ts";

test("context commands check package state and permissions again when run", () => {
  const w = new Workspace();
  let calls = 0,
    allowed = true;
  register({
    id: "test.actions",
    version: "1",
    types: {},
    blocks: [],
    views: [],
    commands: (_, ctx) => [
      {
        label: "Test action",
        shortcut: "Mod+G",
        visible: () => ctx.kind === "token",
        enabled: () => allowed,
        run: () => calls++,
      },
    ],
  });
  assert.equal(resolve(w, { kind: "page" }).length, 0);
  const available = resolve(w, { kind: "token" });
  assert.equal(available.length, 1);
  const e = { key: "g", metaKey: true, preventDefault() {} };
  assert.equal(shortcut(e, available), true);
  allowed = false;
  available[0].run();
  assert.equal(shortcut(e, available), false);
  allowed = true;
  w.layout.disabled = { "": ["test.actions"] };
  available[0].run();
  assert.equal(calls, 1);
  assert.deepEqual(resolve(w, { kind: "token" }), []);
});
test("references retain stable page and block IDs across renames", () => {
  const p = { id: "a/b", title: "before" };
  const link = reference(p, "a #");
  p.title = "after";
  assert.equal(link, "gummer://page/a%2Fb#a%20%23");
  assert.equal(reference(p, "a #"), link);
});
