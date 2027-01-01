import { snapshot as captureInstance } from "../src/instances.ts";
import { discover } from "../src/actions.ts";
import { link } from "../src/membership.ts";
import { definitions, prefix } from "../src/packages/components.ts";
import WebSocket from "ws";
import { patch } from "../server/workspace.mjs";
import { newView } from "../src/catalog.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { server } from "../server/index.mjs";
import {
  prepare,
  project,
  apply,
  movementPreview,
  canObserveMove,
} from "../server/world.mjs";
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
  act(player, { ...move, flipped: true });
  assert.equal(project(world, player).boards[0][1].tokens[0].flipped, true);
  assert.throws(() => act(player, { ...move, flipped: "yes" }));
  assert.throws(() => act(spectator, { ...move, flipped: false }));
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
    const api = (payload, cookie = "") =>
      app.inject({
        method: "POST",
        url: "/api/account",
        headers: { cookie },
        payload,
      });
    const session = async (name, password, op = "register") => {
      const r = await api({ op, name, password });
      assert.equal(r.statusCode, 200, r.body);
      return r.headers["set-cookie"].split(";")[0];
    };
    const key = await session("admin", admin, "login");
    const host = (auth) =>
      app.inject({
        method: "POST",
        url: "/api/host",
        headers: { cookie: auth },
        payload: snapshot,
      });
    assert.equal((await host("bad")).statusCode, 403);
    const { world } = (await host(key)).json();
    assert(world);
    async function client(token, password = "", preview, campaign = world) {
      const s = new WebSocket(base.replace("http", "ws") + "/live", {
        headers: { cookie: token },
      });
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
      send({ op: "join", world: campaign, preview });
      const first = await next(() => true);
      return { s, first, send, next };
    }
    const owner = await client(key);
    owner.send({
      op: "profile",
      seq: 405,
      profile: { display: "Keeper", skin: "Ember", theme: "tavern" },
    });
    await owner.next((x) => x.ack === 405);
    const second = await client(
      key,
      "",
      undefined,
      (await host(key)).json().world,
    );
    assert.equal(second.first.profile.skin, "Ember");
    assert.equal(second.first.profile.display, "Keeper");
    assert.equal(second.first.profile.theme, "tavern");
    second.s.close();
    assert(!JSON.stringify(owner.first).includes("Other campaign"));
    async function invite(name) {
      owner.send({ op: "invite", role: "player" });
      const [token] = (await owner.next((x) => x.invite)).invite;
      const cookie = await session(name, "password123");
      assert.equal((await host(cookie)).statusCode, 403);
      assert.equal(
        (await api({ op: "lobby", token }, cookie)).json().info.role,
        "player",
      );
      const results = await Promise.all(
        [1, 2].map(() => api({ op: "accept", token }, cookie)),
      );
      assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 400]);
      return cookie;
    }
    const aKey = await invite("Ada"),
      bKey = await invite("Ben");
    assert((await client("bad")).first.error);
    const a = await client(aKey),
      b = await client(bKey);
    assert.deepEqual(a.first.state.available, [{ id: pc.id, title: pc.title }]);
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
    const preview = await client(key, "", a.first.me.id);
    assert.equal(preview.first.me.role, "player");
    assert(!JSON.stringify(preview.first).includes("Private plot"));
    preview.send({ op: "create", title: "Should fail" });
    assert((await preview.next((x) => x.error)).error);
    preview.s.close();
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
    a.send({ ...move, op: "previewMove", extra: "secret" });
    const ghost = (await b.next((x) => x.ghost)).ghost;
    assert.deepEqual(ghost, {
      source: ghost.source,
      board: move.board,
      token: move.token,
      x: 200,
      y: 100,
    });
    a.send({ op: "previewMove", cancel: true });
    assert.deepEqual((await b.next((x) => x.ghost)).ghost, {
      source: ghost.source,
    });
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
    a.send({
      op: "chat",
      text: "secret whisper",
      audience: "whisper",
      recipient: b.first.me.id,
      seq: 121,
    });
    const sent = await a.next((x) => x.ack === 121);
    assert.equal(sent.state.feed.at(-1).text, "secret whisper");
    const received = await b.next(
      (x) => x.state?.revision === sent.state.revision,
    );
    assert.equal(received.state.feed.at(-1).text, "secret whisper");
    const filtered = await owner.next(
      (x) => x.state?.revision === sent.state.revision,
    );
    assert(!JSON.stringify(filtered).includes("secret whisper"));
    a.send({
      op: "profile",
      seq: 122,
      profile: {
        display: "Moon",
        skin: "Custom",
        custom: "#804321",
        sound: true,
        visibility: "Mine",
        color: "invalid",
      },
    });
    const saved = await a.next((x) => x.ack === 122);
    assert.equal(saved.profile.visibility, "Mine");
    const contact = saved.state.contacts.find((c) => c.id === a.first.me.id);
    assert.equal(contact.display, "Moon");
    assert.equal(contact.dice, "#804321");
    assert.equal(contact.color, "#73daca");
    assert(!("visibility" in contact || "sound" in contact));
    a.send({
      op: "roll",
      expr: "d20+3",
      mode: 1,
      actor: pc.id,
      caption: "Stealth",
    });
    const result = await b.next((x) => x.state?.rolls.length);
    assert.equal(result.state.rolls[0].values.length, 2);
    assert.equal(result.state.feed.at(-1).who, pc.title);
    assert.equal(result.state.feed.at(-1).caption, "Stealth");
    assert.equal(result.state.feed.at(-1).dice, "#804321");
    assert.equal(
      result.state.feed.at(-1).roll.total,
      result.state.rolls[0].total,
    );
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
    const actor = shared.state.pages.find((p) => p.id === pc.id);
    const hammer = [...definitions.values()].find(
      (r) => r.kind === "weapon" && r.name === "Warhammer",
    );
    const weapon = link(actor.database, prefix + hammer.id, {
      "local.equipped": true,
    });
    const source = materialize(w, hammer, pc.id);
    const instance = captureInstance(
      source,
      w.docs.get(source.id),
      prefix + hammer.id,
    );
    instance.title = "Personal hammer";
    const personalWeapon = link(actor.database, instance.id, {
      "local.equipped": true,
    });
    personalWeapon.instance = JSON.parse(JSON.stringify(instance));
    const actorDoc = new Map(shared.state.documents).get(actor.id);
    a.send({
      op: "patch",
      seq: 601,
      pages: [
        { key: actor.id, page: actor, doc: actorDoc, base: actor.revision },
      ],
    });
    const equipped = await a.next((x) => x.ack === 601 || x.rejected === 601);
    assert.equal(equipped.error, undefined);
    const synced = await owner.next(
      (x) => x.state?.revision === equipped.state.revision,
    );
    assert.deepEqual(
      synced.state.pages.find((p) => p.id === pc.id).database.entries,
      [weapon, personalWeapon],
    );
    const actorData = readSheet(w, actor);
    const attack = discover({
      actor: actorData,
      read: () => undefined,
      enabled: () => true,
    }).find((x) => x.id.includes(personalWeapon.id));
    a.send({
      op: "action",
      actor: actor.id,
      board: board.id,
      token: board.tokens[0].id,
      action: attack.id,
      targets: [board.tokens[0].id],
      config: {},
      seq: 602,
    });
    const executed = await a.next((x) => x.ack === 602 || x.rejected === 602);
    assert.equal(executed.error, undefined);
    assert.equal(executed.state.feed.at(-1).card.lines[0].role, "attack");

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
    const rejoined = await client(aKey);
    assert.deepEqual(
      rejoined.first.state.pages.find((p) => p.id === pc.id).database.entries,
      [weapon, personalWeapon],
    );
    assert.equal(rejoined.first.state.boards[0][1].tokens[0].x, 200);
    assert.deepEqual(
      new Map(rejoined.first.state.documents).get(page.id),
      rich,
    );
    w.docs = new Map(rejoined.first.state.documents);
    assert.equal(readSheet(w, pc).properties["standard.hp"], 6);
    const lobby = (await api({ op: "lobby" }, key)).json();
    const adminMember = lobby.members.find((m) => m.role === "gm");
    const adminRemoval = {
      op: "membership",
      world,
      member: adminMember.id,
      role: "remove",
    };
    assert.equal((await api(adminRemoval, key)).statusCode, 400);
    const promote = {
      op: "membership",
      world,
      account: lobby.users.find((u) => u.name === "Ben").id,
      role: "gm",
    };
    assert.equal((await api(promote, aKey)).statusCode, 400);
    assert.equal((await api(promote, key)).statusCode, 200);
    assert.equal((await api(adminRemoval, key)).statusCode, 200);
    assert((await client(key)).first.error);
    assert.equal((await client(bKey)).first.me.role, "gm");
    assert.equal((await api({ op: "logout" }, bKey)).statusCode, 200);
    assert((await client(bKey)).first.error);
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

import { choices, party, placeParty } from "../server/party.mjs";
test("Only PCs can be claimed, claims serialize and presentation spawns once", () => {
  const { pc, secret, snapshot, scene } = campaign(),
    w = prepare(snapshot);
  const rival = { ...player, id: "other" };
  const users = [player, rival, spectator, gm];
  w.boards[0][1].tokens = [];
  assert.throws(() => party(w, player, { op: "claim", page: secret.id }));
  assert.throws(() => party(w, spectator, { op: "claim", page: pc.id }));
  party(w, player, { op: "claim", page: pc.id });
  assert.throws(() => party(w, rival, { op: "claim", page: pc.id }));
  assert.deepEqual(choices(w, rival).available, []);
  assert.throws(() =>
    party(w, player, { op: "present", board: scene.boardId }),
  );
  party(w, gm, { op: "present", board: scene.boardId });
  placeParty(w, users);
  placeParty(w, users);
  const view = project(w, player);
  assert.equal(view.boards[0][1].tokens.length, 1);
  assert.equal(view.boards[0][1].tokens[0].movable, true);
  assert.equal(project(w, rival).boards[0][1].tokens[0].movable, false);
  assert(!view.pages.some((p) => p.id === secret.id));
});

import { creationTypes, defaultType, matches } from "../src/catalog.ts";
import { commandsFor } from "../src/palette.ts";
import { isType } from "../src/packages/policy.ts";
import { materialize, key } from "../src/packages/revised.ts";
import { lookup, entry, registerEntries } from "../src/library.ts";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

test("Character ownership grants board access without scene notes or hidden tokens", () => {
  const { pc, board, snapshot, scene } = campaign();
  const w = prepare(snapshot);
  w.acl.push({ page: pc.id, user: player.id, right: "owner" });
  new Map(w.documents).get(scene.id).content.push({
    type: "paragraph",
    content: [{ type: "text", text: "The secret door" }],
  });
  const hidden = board.tokens[1];
  hidden.hidden = true;
  const view = project(w, player);
  assert.equal(view.pages.find((p) => p.id === scene.id).boardOnly, true);
  assert(!JSON.stringify(view).includes("The secret door"));
  assert(!JSON.stringify(view).includes(hidden.id));
  assert.equal(project(w, spectator).boards.length, 0);
  const move = {
    op: "move",
    board: board.id,
    x: 10,
    y: 20,
    token: board.tokens[0].id,
  };
  apply(w, player, move, []);
  w.controls.push({ board: board.id, token: hidden.id, user: player.id });
  assert.throws(() => apply(w, player, { ...move, token: hidden.id }, []));
  board.tokens[0].hidden = true;
  assert.equal(project(w, player).boards.length, 0);
  w.present = board.id;
  assert.equal(project(w, player).boards.length, 1);
  assert(!JSON.stringify(project(w, player)).includes("The secret door"));
  w.acl.push({ page: scene.id, user: player.id, right: "view" });
  assert(JSON.stringify(project(w, player)).includes("The secret door"));
});
test("GM sections survive full-page saves and never reach a shared reader", () => {
  const { snapshot, secret } = campaign(),
    w = prepare(snapshot);
  w.acl.push({ page: secret.id, user: "*", right: "edit" });
  const doc = new Map(w.documents).get(secret.id);
  const hidden = {
    type: "gmSection",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Hidden treasure" }],
      },
    ],
  };
  doc.content.unshift(hidden);
  for (const u of [player, spectator])
    assert(!JSON.stringify(project(w, u)).includes("gmSection"));
  const visible = structuredClone(
    new Map(project(w, player).documents).get(secret.id),
  );
  visible.content.push({
    type: "paragraph",
    content: [{ type: "text", text: "I searched" }],
  });
  const save = (d) =>
    patch(w, player, {
      pages: [{ key: secret.id, page: secret, base: secret.revision, doc: d }],
    });
  assert.throws(() => save(doc));
  save(visible);
  assert(JSON.stringify(project(w, gm)).includes("Hidden treasure"));
  assert(JSON.stringify(project(w, player)).includes("I searched"));
  assert(!JSON.stringify(project(w, player)).includes("Hidden treasure"));
});
test("Player batch is rooted under an owned PC even for out-of-order children", () => {
  const { snapshot, pc, secret } = campaign(),
    w = prepare(snapshot);
  w.acl.push(
    { page: pc.id, user: player.id, right: "owner" },
    { page: secret.id, user: player.id, right: "edit" },
  );
  const row = (key, parentId, typeId = "core.page") => ({
    key,
    base: null,
    page: { id: key, title: key, typeId, parentId, properties: {} },
    doc: { type: "doc", content: [] },
  });
  for (const bad of [
    row("new", null),
    row("new", secret.id),
    row("new", pc.id, "five.npc"),
    row("new", pc.id, "table.scene"),
    row("new", pc.id, "five.pc"),
  ]) {
    assert.throws(() => patch(structuredClone(w), player, { pages: [bad] }));
  }
  patch(w, player, { pages: [row("child", "parent"), row("parent", pc.id)] });
  assert.equal(
    project(w, player).pages.find((p) => p.id === "child").parentId,
    "parent",
  );
  const temp = new Workspace();
  const fresh = temp.create("five.pc", "New hero", null);
  patch(w, player, {
    onboarding: true,
    pages: temp.list.reverse().map((page) => ({
      key: page.id,
      page,
      doc: temp.docs.get(page.id),
      base: null,
    })),
  });
  assert.equal(w.pages.find((p) => p.id === fresh.id).parentId, pc.parentId);
});
test("The palette, database defaults and item filters resolve package replacements", () => {
  const { w, pc } = campaign();
  assert.equal(
    defaultType(w, { database: { defaultType: "core.pc" } }),
    "five.pc",
  );
  assert(
    !creationTypes(w).some(([id]) =>
      ["core.item", "five.weapon", "core.pc"].includes(id),
    ),
  );
  assert(isType("five.weapon", "core.item"));
  assert(matches(w, pc, { key: "type", op: "eq", value: "core.pc" }));
  w.remote = { gm: false };
  w.activePC = pc.id;
  pc.right = "owner";
  assert.deepEqual(
    creationTypes(w)
      .map(([id]) => id)
      .sort(),
    ["core.database", "core.page", "five.item"],
  );
  assert(
    !commandsFor(
      w,
      "scene",
      () => {},
      () => {},
    ).length,
  );
  w.layout.disabled = { "": ["five.revised"] };
  assert(creationTypes(w).some(([id]) => id === "core.item"));
  w.preview = true;
  assert.deepEqual(
    commandsFor(
      w,
      "",
      () => {},
      () => {},
    ),
    [],
  );
});
test("Package references stay outside campaign snapshots and equipment keeps its category", () => {
  const w = new Workspace(),
    root = w.createCampaign("Campaign");
  const rows = JSON.parse(
    gunzipSync(
      Buffer.from(
        readFileSync(
          new URL("../src/packages/revised.txt", import.meta.url),
          "utf8",
        ),
        "base64",
      ),
    ),
  );
  const item = rows.find((r) => r.kind === "weapon");
  const p = materialize(w, item, root.id);
  assert.equal(p.typeId, "five.item");
  assert.equal(readSheet(w, p).properties[key("category")], "Weapon");
  const id = "pkg:five.revised:fireball";
  registerEntries([
    {
      id,
      title: "Fireball",
      group: "Spells",
      packageId: "five.revised",
      typeId: "five.spell",
      open() {},
    },
  ]);
  assert.equal(lookup(w, "fireball")[0].id, id);
  assert.equal(lookup(w, "fireball", "core.item").length, 0);
  assert(
    !w.campaignSnapshot(root.id).pages.some((p) => p.title === "Fireball"),
  );
  w.layout.disabled = { "": ["five.revised"] };
  assert.equal(entry(w, id), undefined);
});
test("chat identity, privacy and blind dice survive world serialization", () => {
  const { snapshot, pc, secret } = campaign();
  const w = prepare(snapshot);
  const users = [
    gm,
    player,
    spectator,
    { id: "friend", role: "player", name: "Friend" },
  ];
  const act = (u, m) => apply(w, u, m, users);
  const feed = (u) => project(JSON.parse(JSON.stringify(w)), u).feed;
  w.acl.push({ page: pc.id, user: player.id, right: "owner" });
  const chat = { op: "chat", actor: pc.id, text: "Look out!" };
  act(player, chat);
  assert.equal(feed(spectator)[0].who, pc.title);
  assert.throws(() => act(player, { ...chat, actor: secret.id }));
  assert.throws(() => act(spectator, chat));
  assert.throws(() => act(player, { ...chat, text: " " }));
  assert.throws(() =>
    act(player, { ...chat, audience: "whisper", recipient: "missing" }),
  );
  act(player, { ...chat, audience: "whisper", recipient: "friend" });
  assert.equal(feed(gm).length, 1);
  assert.equal(feed(users[3]).length, 2);
  act(player, { op: "roll", expr: "d20+5", mode: 1, audience: "blind" });
  assert.equal(feed(player).length, 2);
  assert.equal(feed(gm).at(-1).roll.values.length, 2);
  assert.deepEqual(project(w, player).rolls, []);
  act(player, { ...chat, audience: "gm" });
  act(player, { ...chat, audience: "self" });
  assert.equal(feed(player).length, 4);
  assert.equal(feed(gm).length, 3);
  assert.equal(feed(spectator).length, 1);
});
test("Combat is scene-scoped, filters hidden actors and enforces turn ownership", () => {
  const { w: workspace, board, pc, scene } = campaign();
  const sheet = readSheet(workspace, pc);
  sheet.properties["standard.dex"] = 18;
  writeSheet(workspace, pc, sheet);
  const snapshot = workspace.campaignSnapshot(pc.parentId);
  const w = prepare(snapshot);
  const [a, b, c] = board.tokens;
  b.hidden = true;
  w.acl.push(
    { page: pc.id, user: player.id, right: "owner" },
    { page: scene.id, user: spectator.id, right: "view" },
  );
  const send = (user, action, extra = {}) => {
    const old = w.events?.[0];
    apply(
      w,
      user,
      {
        op: "event",
        board: board.id,
        command: {
          action,
          eventId: old?.id,
          revision: old?.revision,
          ...extra,
        },
      },
      [],
    );
  };
  const ids = [a.id, b.id];
  assert.throws(() => send(player, "start", { ids }));
  send(gm, "start", { ids });
  assert.equal(project(w, player).events[0].participants.length, 1);
  assert.equal(project(w, { role: "player", id: "other" }).events.length, 0);
  assert.throws(() => send(spectator, "roll", { token: a.id }));
  send(player, "roll", { token: a.id });
  assert.equal(
    w.events[0].participants.find((row) => row.id === a.id).bonus,
    4,
  );
  assert.throws(() => send(player, "roll", { token: a.id }));
  send(gm, "set", { token: a.id, score: 30 });
  send(gm, "fill");
  const initiative = project(w, player).feed.filter(
    (e) => e.caption === "Initiative",
  );
  assert.equal(initiative.length, 1);
  assert.equal(initiative[0].token, a.id);
  assert.equal(initiative[0].roll.total, initiative[0].roll.values[0] + 4);
  assert(project(w, gm).feed.some((e) => e.token === b.id));
  send(gm, "begin");
  assert.equal(w.events[0].current, a.id);
  const stale = w.events[0].revision;
  send(player, "next", { token: a.id });
  assert(!JSON.stringify(project(w, player).events).includes(b.id));
  assert.throws(() => send(player, "next", { token: a.id }));
  assert.throws(() => send(gm, "next", { revision: stale }));
  send(gm, "next");
  assert.equal(w.events[0].round, 2);
  send(gm, "previous");
  assert.equal(w.events[0].round, 1);
  send(gm, "pause");
  assert.throws(() => send(gm, "next"));
  send(gm, "resume");
  send(gm, "add", { token: c.id });
  send(gm, "up", { token: c.id });
  assert.equal(w.events[0].current, b.id);
  send(gm, "remove", { token: c.id });
  apply(w, gm, { op: "remove", board: board.id, token: b.id }, []);
  assert.equal(w.events[0].current, a.id);
  send(gm, "end");
  assert.equal(w.events.length, 0);
  assert.equal(project(w, player).feed.at(-1).text, "Combat ended");
});

test("movement previews enforce current visibility and control without persisting coordinates", () => {
  const { scene, board, pc, snapshot } = campaign(),
    world = prepare(snapshot);
  const point = { board: board.id, token: board.tokens[0].id, x: 112, y: 77 };
  assert.equal(canObserveMove(world, player, point), false);
  world.acl.push({ page: scene.id, user: "*", right: "view" });
  assert.equal(canObserveMove(world, spectator, point), true);
  assert.equal(movementPreview(world, spectator, point), undefined);
  assert.equal(movementPreview(world, player, point), undefined);
  world.acl.push({ page: pc.id, user: player.id, right: "control" });
  const before = structuredClone(world);
  assert.deepEqual(movementPreview(world, player, point), point);
  assert.equal(
    movementPreview(world, player, { ...point, x: Infinity }),
    undefined,
  );
  assert.deepEqual(world, before);
  world.boards[0][1].tokens[0].hidden = true;
  assert.equal(movementPreview(world, player, point), undefined);
  assert.equal(canObserveMove(world, spectator, point), false);
  assert.deepEqual(movementPreview(world, gm, point), point);
  assert.equal(canObserveMove(world, gm, point), true);
});
