import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace, portable } from "../src/storage.ts";
import { newBoard } from "../src/model.ts";
import { block } from "../src/packages/registry.ts";
async function legacy(data) {
  globalThis.indexedDB = new IDBFactory();
  await new Promise((resolve, reject) => {
    const req = indexedDB.open("gummer", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("boards").put(data, "current");
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
    req.onerror = reject;
  });
}
const open = async () => {
  const ws = new Workspace();
  await ws.open();
  return ws;
};
test("upgrade once, extract and reassemble images without replacing current", async () => {
  const data = newBoard(true);
  data.tokens[0].art = "data:image/png;base64,AAAA";
  await legacy(data);
  const ws = await open();
  assert.equal(ws.active.boardId, data.id);
  assert.match(ws.boards.get(data.id).tokens[0].art, /^asset:/);
  assert.deepEqual(portable(ws.boards.get(data.id)), data);
  const next = await open();
  assert.equal(next.list.length, 2);
  assert.equal(next.active.id, ws.active.id);
});
test("invalid legacy record is left intact and never replaced by demo data", async () => {
  const data = { version: 0 };
  await legacy(data);
  const ws = new Workspace();
  await assert.rejects(ws.open());
  const req = ws.db.transaction("boards").objectStore("boards").get("current");
  const saved = await new Promise(
    (resolve) => (req.onsuccess = () => resolve(req.result)),
  );
  assert.deepEqual(saved, data);
});
test("stale tab cannot overwrite current workspace", async () => {
  globalThis.indexedDB = new IDBFactory();
  const a = await open(),
    b = await open();
  a.active.title = "Authoritative";
  a.commit(a.active);
  await a.flush();
  b.active.title = "Stale";
  b.commit(b.active);
  await b.flush();
  assert.ok(b.failed);
  assert.equal((await open()).active.title, "Authoritative");
});
test("duplicating a tree remaps owned boards, tokens and internal references only", async () => {
  globalThis.indexedDB = new IDBFactory();
  const w = await open(),
    scene = w.active;
  const child = w.create("core.page", "Inner", scene.id);
  const doc = w.docs.get(scene.id);
  const refs = [child.id, scene.parentId].map((objectId) =>
    block("pageLink", "", { objectId }),
  );
  doc.content.push(block("paragraph", "", {}, refs));
  const copy = w.duplicate(scene);
  const cloned = w.docs.get(copy.id);
  const links = cloned.content.at(-1).content;
  assert.equal(
    links[0].attrs.objectId,
    w.list.find((p) => p.parentId === copy.id).id,
  );
  assert.equal(links[1].attrs.objectId, scene.parentId);
  assert.notEqual(cloned.content[0].attrs.id, doc.content[0].attrs.id);
  assert.notEqual(copy.boardId, scene.boardId);
  assert.notEqual(
    w.boards.get(copy.boardId).tokens[0].id,
    w.boards.get(scene.boardId).tokens[0].id,
  );
});
