import { patch } from "../server/workspace.mjs";
import { newView } from "../src/catalog.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { server } from "../server/index.mjs";
import { prepare, project, apply } from "../server/world.mjs";
import { Workspace } from "../src/storage.ts";
import { newBoard } from "../src/model.ts";
import "../src/packages/revised.ts";
import { readSheet, writeSheet } from "../src/sections.ts";
function campaign() {
  const w = new Workspace(),
    root = w.create("core.campaign", "Adventure", null);
  const pc = w.create("five.pc", "Dorian", root.id),
    secret = w.create("core.page", "Private plot", root.id);
  const board = newBoard(true);
  board.tokens[0].target = { objectId: pc.id };
  board.tokens[1].instance = {
    id: "private",
    properties: { secret: "Unrevealed" },
  };
  const scene = w.create("table.scene", "Bridge", root.id, board);
  w.create("core.campaign", "Other campaign", null);
  return { w, pc, scene, secret, board, snapshot: w.campaignSnapshot(root.id) };
}
const gm = { id: "gm", role: "gm" },
  player = { id: "player", role: "player" },
  spectator = { id: "spectator", role: "spectator" };
test("inheritance, explicit denials, token overrides and spectator limits", () => {
  const { scene, pc, board, snapshot } = campaign(),
    world = prepare(snapshot);
  const act = (u, m) => apply(world, u, m, [gm, player, spectator]);
  assert.equal(project(world, player).pages.length, 0);
  act(gm, { op: "share", page: scene.parentId, user: "*", right: "view" });
  assert(!JSON.stringify(project(world, player)).includes("Unrevealed"));
  act(gm, { op: "share", page: pc.id, user: "*", right: "owner" });
  const move = {
    op: "move",
    board: scene.boardId,
    token: board.tokens[0].id,
    x: 12,
    y: 42,
  };
  act(player, move);
  assert.throws(() => act(spectator, move));
  assert.throws(() => act(spectator, { op: "roll", expr: "d20" }));
  act(gm, { ...move, op: "assign", user: "gm" });
  assert.throws(() => act(player, move));
  act(gm, { ...move, op: "assign", user: player.id });
  act(player, move);
  act(gm, { op: "share", page: scene.id, user: player.id, right: "none" });
  assert.throws(() => act(player, move));
  assert.equal(project(world, player).boards.length, 0);
});
test(
  "headless host, two players, denial, persistence, revocation and sheet changes",
  { timeout: 18000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "gummer-")),
      admin = "temporary-server-test-key";
    let app, base;
    const sockets = new Set();
    async function start() {
      app = await server({ dir, admin });
      base = await app.listen({ host: "127.0.0.1", port: 0 });
    }
    async function stop() {
      for (const s of sockets) s.close();
      await app.close();
    }
    t.after(async () => {
      await stop();
      rmSync(dir, { recursive: true, force: true });
    });
    await start();
    const { w, pc, scene, board, snapshot } = campaign();
    const host = (auth) =>
      app.inject({
        method: "POST",
        url: "/api/host",
        headers: { authorization: "Bearer " + auth },
        payload: snapshot,
      });
    assert.equal((await host("bad")).statusCode, 403);
    const key = (await host(admin)).json().token;
    async function client(token, password = "") {
      const s = new WebSocket(base.replace("http", "ws") + "/live");
      sockets.add(s);
      const queue = [];
      let wake;
      s.onmessage = (e) => {
        queue.push(JSON.parse(e.data));
        wake?.();
      };
      async function next(match) {
        while (true) {
          while (queue.length) {
            const data = queue.shift();
            if (match(data)) return data;
          }
          await new Promise((r) => (wake = r));
        }
      }
      await once(s, "open");
      const send = (m) => s.send(JSON.stringify(m));
      send({ op: "join", token, password });
      const first = await next(() => true);
      return { s, first, send, next };
    }
    const owner = await client(key);
    assert(!JSON.stringify(owner.first).includes("Other campaign"));
    async function invite(name, password = "") {
      owner.send({ op: "invite", role: "player", name, password });
      return (await owner.next((x) => x.invite)).invite;
    }
    const aKey = await invite("Ada", "pass"),
      bKey = await invite("Ben");
    assert((await client(aKey, "bad")).first.error);
    const a = await client(aKey, "pass"),
      b = await client(bKey);
    assert.deepEqual(a.first.state.pages, []);
    owner.send({
      op: "share",
      page: scene.id,
      user: "*",
      right: "view",
      seq: 1,
    });
    owner.send({
      op: "share",
      page: pc.id,
      user: a.first.me.id,
      right: "owner",
      seq: 2,
    });
    await owner.next((x) => x.ack === 2);
    const view = await b.next((x) => x.state?.revision === 2);
    assert(!JSON.stringify(view).includes("Dorian"));
    const move = {
      op: "move",
      board: scene.boardId,
      token: board.tokens[0].id,
      x: 200,
      y: 100,
    };
    b.send({ ...move, role: "gm" });
    assert((await b.next((x) => x.error)).error);
    b.send({ op: "share", page: pc.id, user: "*", right: "owner" });
    assert((await b.next((x) => x.error)).error);
    a.send(move);
    await b.next((x) => x.move?.x === 200);
    a.send({ op: "create", title: "Personal journal", seq: 11 });
    const note = await a.next((x) => x.ack === 11);
    assert(note.state.pages.some((p) => p.title === "Personal journal"));
    const hidden = await b.next(
      (x) => x.state?.revision === note.state.revision,
    );
    assert(!JSON.stringify(hidden).includes("Personal journal"));
    const data = readSheet(w, pc);
    data.properties["standard.hp"] = 6;
    writeSheet(w, pc, data);
    const edit = {
      op: "edit",
      page: pc.id,
      doc: w.docs.get(pc.id),
      base: pc.revision,
      seq: 3,
    };
    a.send(edit);
    await a.next((x) => x.ack === 3);
    a.send(edit);
    assert.match((await a.next((x) => x.error)).error, /changed/);
    a.send({ op: "roll", expr: "d20+3", mode: 1 });
    const result = await b.next((x) => x.state?.rolls.length);
    assert.equal(result.state.rolls[0].values.length, 2);
    const image = "asset:11111111-2222-3333-4444-555555555555";
    const rich = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Discovery" }],
        },
        { type: "image", attrs: { src: image } },
      ],
    };
    const page = {
      ...scene,
      id: "journal",
      title: "Discovery",
      typeId: "core.page",
      boardId: undefined,
    };
    const record = { key: page.id, page, doc: rich, base: null };
    owner.send({
      op: "patch",
      pages: [record],
      assets: [[image, "data:image/png;base64,AA=="]],
      seq: 12,
    });
    await owner.next((x) => x.ack === 12);
    const personal = note.state.pages.find(
      (p) => p.title === "Personal journal",
    );
    a.send({
      op: "patch",
      pages: [
        {
          key: personal.id,
          page: personal,
          base: personal.revision,
          doc: rich,
        },
      ],
      seq: 13,
    });
    assert.match((await a.next((x) => x.rejected === 13)).error, /unavailable/);
    owner.send({
      op: "share",
      page: page.id,
      user: a.first.me.id,
      right: "view",
      seq: 14,
    });
    const shared = await a.next((x) => x.assets?.some(([id]) => id === image));
    assert.deepEqual(new Map(shared.state.documents).get(page.id), rich);
    a.send({
      op: "patch",
      pages: [
        {
          key: personal.id,
          page: { ...personal, title: "Rollback" },
          base: personal.revision,
          doc: rich,
        },
        { ...record, base: 1 },
      ],
      seq: 15,
    });
    assert((await a.next((x) => x.rejected === 15)).error);
    assert(
      !(await a.next((x) => x.state)).state.pages.some(
        (p) => p.title === "Rollback",
      ),
    );
    const closed = once(b.s, "close");
    owner.send({ op: "revoke", user: b.first.me.id });
    await closed;
    await stop();
    await start();
    assert((await client(bKey)).first.error);
    const rejoined = await client(aKey, "pass");
    assert.equal(rejoined.first.state.boards[0][1].tokens[0].x, 200);
    assert.deepEqual(
      new Map(rejoined.first.state.documents).get(page.id),
      rich,
    );
    w.docs = new Map(rejoined.first.state.documents);
    assert.equal(readSheet(w, pc).properties["standard.hp"], 6);
  },
);

test("hosted batch creates and removes a scene, a rich page and a custom template", () => {
  const { snapshot } = campaign(),
    world = prepare(snapshot),
    root = world.pages[0];
  const db = {
    ...root,
    id: "db",
    parentId: root.id,
    typeId: "core.database",
    database: { views: [newView()], members: [] },
  };
  const doc = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Library" }],
      },
    ],
  };
  const t = { id: "custom.abc", name: "Lore", doc, fields: [] };
  const b = newBoard();
  const scene = {
    ...root,
    id: "scene",
    parentId: root.id,
    typeId: "table.scene",
    boardId: b.id,
  };
  patch(world, gm, {
    pages: [db, scene].map((page) => ({ key: page.id, page, doc, base: null })),
    boards: [{ key: b.id, data: b, base: null }],
    schemaBase: 0,
    schema: { fields: [], templates: [t] },
  });
  assert.deepEqual(world.schema.templates, [t]);
  assert.deepEqual(new Map(world.documents).get(db.id), doc);
  assert.equal(new Map(world.boards).get(b.id).versionCounter, 1);
  patch(world, gm, {
    pages: [{ key: "scene", base: 1 }],
    boards: [{ key: b.id, base: 1 }],
  });
  assert.equal(new Map(world.boards).has(b.id), false);
  assert(!world.pages.some((p) => p.id === "scene"));
});
test("hosted editor rejects forged access, board changes and stale saves", () => {
  const { snapshot, pc, board } = campaign(),
    w = prepare(snapshot);
  const update = {
    pages: [
      {
        key: pc.id,
        page: { ...pc, title: "Revised", right: "owner" },
        doc: { type: "doc", content: [{ type: "paragraph" }] },
        base: pc.revision,
      },
    ],
  };
  assert.throws(() => patch(w, player, update));
  apply(w, gm, { op: "share", page: pc.id, user: player.id, right: "edit" }, [
    player,
  ]);
  patch(w, player, update);
  assert.equal(project(w, player).pages[0].right, "edit");
  assert.throws(() => patch(w, player, update), /changed/);
  assert.throws(() =>
    patch(w, player, { boards: [{ key: board.id, base: 0, data: board }] }),
  );
  assert.throws(() =>
    patch(w, player, { schema: { fields: [], templates: [] }, schemaBase: 0 }),
  );
  assert.throws(() => patch(w, player, { disabled: [] }));
  assert.throws(() => patch(w, spectator, update));
  apply(
    w,
    gm,
    { op: "move", board: board.id, token: board.tokens[0].id, x: 33, y: 44 },
    [],
  );
  assert.throws(
    () => patch(w, gm, { boards: [{ key: board.id, data: board, base: 0 }] }),
    /Scene changed/,
  );
});
test("remote commits include all dirty objects without opening local storage", () => {
  const batch = [];
  const workspace = new Workspace({
    gm: true,
    save: (writes) => batch.push(...writes),
  });
  const root = workspace.create("core.campaign", "Journal", null);
  const page = workspace.create("table.scene", "Marsh", root.id);
  workspace.commit();
  assert(
    batch.some(([store, id]) => store === "boards" && id === page.boardId),
  );
  assert(batch.some(([store, id]) => store === "documents" && id === page.id));
  workspace.remove(page);
  workspace.commit();
  assert(
    batch.some(
      ([store, id, value]) => store === "pages" && id === page.id && !value,
    ),
  );
  assert.equal(workspace.unsaved, false);
});
