import { Acting, recipients, matchesIntent } from "../src/acting.ts";
import { link } from "../src/membership.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { apply, prepare, project } from "../server/world.mjs";
import { Workspace } from "../src/storage.ts";
import { materialize } from "../src/packages/revised.ts";
import { Board, newBoard } from "../src/model.ts";
import { place } from "../src/entities.ts";
import { readSheet, writeSheet } from "../src/sections.ts";
import { slots } from "../src/packages/pc.ts";
import { boxSelection, focusFrame, translate } from "../src/interactions.ts";
import { transition } from "../src/events.ts";
import {
  discover,
  execute,
  amount,
  rollDeferredDamage,
} from "../src/actions.ts";

const rows = JSON.parse(
  gunzipSync(
    Buffer.from(readFileSync("src/packages/revised.txt", "utf8"), "base64"),
  ),
);
const gm = { role: "gm", id: "gm" },
  player = { role: "player", id: "hero" },
  other = { role: "player", id: "other" };
function fixture() {
  const w = new Workspace(),
    root = w.create("core.campaign", "Arena", null);
  const pc = w.create("five.pc", "Morgan", root.id);
  const weapon = materialize(
    w,
    rows.find((r) => r.kind === "weapon" && r.name === "Warhammer"),
    pc.id,
  );
  const dragon = materialize(
    w,
    rows.find((r) => r.kind === "npc" && r.name === "Adult Black Dragon"),
    root.id,
  );
  const hero = readSheet(w, pc);
  Object.assign(hero.properties, {
    "standard.str": 16,
    "five.wis": 18,
  });
  const pool = slots(hero);
  pool.counts[1] = [1, 1];
  pool.counts[2] = [1, 1];
  pool.store();
  writeSheet(w, pc, hero);
  for (const name of ["Cleric", "Cure Wounds", "Fireball"]) {
    const r = rows.find(
      (r) => ["class", "spell"].includes(r.kind) && r.name === name,
    );
    link(pc.database, "pkg:five.revised:" + r.id, { "local.prepared": true });
  }
  link(pc.database, weapon.id, { "local.equipped": true });
  const board = new Board(newBoard());
  const a = place(w, board, pc, { x: 40, y: 40 }),
    b = place(w, board, dragon, { x: 120, y: 40 }),
    c = place(w, board, dragon, { x: 200, y: 40 });
  const scene = w.create("table.scene", "Field", root.id, board.data);
  const world = prepare(w.campaignSnapshot(root.id));
  world.acl.push(
    { page: pc.id, user: player.id, right: "owner" },
    { page: scene.id, user: "*", right: "view" },
  );
  const context = {
    actor: readSheet(w, pc),
    token: a,
    board: board.data,
    enabled: () => true,
    read: (id) => (w.pages.has(id) ? readSheet(w, w.pages.get(id)) : undefined),
  };
  const actions = discover(context);
  const request = (name, config = {}) => ({
    op: "action",
    actor: pc.id,
    token: a.id,
    board: scene.boardId,
    action: actions.find((a) => a.name === name).id,
    config,
    targets: [b.id],
  });
  const send = (u, m) => apply(world, u, m, [player, gm, other]);
  return {
    a,
    b,
    c,
    pc,
    hero,
    dragon,
    weapon,
    world,
    scene,
    board,
    context,
    request,
    send,
  };
}
test("box selection works in reverse and a group moves atomically with preserved offsets", () => {
  const { a, b, c, board, send, world } = fixture();
  assert.deepEqual(
    [
      ...boxSelection(
        board.data.tokens,
        { x: 159, y: 80 },
        { x: 1, y: 1 },
        80,
        [c.id],
      ),
    ],
    [c.id, a.id, b.id],
  );
  const tokens = world.boards[0][1].tokens;
  const from = structuredClone(tokens.slice(0, 2));
  const move = { op: "moveGroup", board: board.data.id, from, dx: 45, dy: -37 };
  assert.throws(() => send(player, move));
  assert.deepEqual(tokens.slice(0, 2), from);
  world.controls.push({ user: player.id, board: move.board, token: b.id });
  send(player, move);
  assert.equal(tokens[0].x, 85);
  assert.equal(tokens[1].x, 165);
  assert.throws(() => send(player, move));
  assert.equal(
    translate(tokens, Infinity, 0, () => true),
    false,
  );
});
test("focus preserves zoom, fits selections and honors center only", () => {
  const { a, b } = fixture();
  assert.equal(focusFrame([a], 80, 800, 600, 2).zoom, 2);
  assert(focusFrame([a], 80, 800, 600, 0.2).zoom * 80 * 0.91 >= 64);
  assert.equal(focusFrame([a], 80, 800, 600, 0.2, true).zoom, 0.2);
  assert.equal(focusFrame([a, b], 80, 800, 600, 1).x, 80);
});
test("group combat commands check revision and cannot be issued by players", () => {
  const { a, b, c, board } = fixture();
  let event;
  const act = (action, ids, gm = true) =>
    transition(
      event,
      board.data.id,
      board.data.tokens,
      { action, ids, eventId: event?.id, revision: event?.revision },
      gm,
      () => true,
      () => 0,
    );
  event = act("start", [a.id]);
  assert.throws(() => act("include", [b.id, c.id], false));
  event = act("include", [a.id, b.id, c.id]);
  assert.equal(event.participants.length, 3);
  event = act("begin");
  event = act("exclude", [a.id, b.id]);
  assert.equal(event.current, c.id);
  assert.equal(act("exclude", [c.id]), undefined);
});
test("weapon and monster actions use source dice, ability, proficiency and target AC", () => {
  const { a, b, context, request, dragon } = fixture();
  const { card } = execute(
    context,
    request("Warhammer", { mode: 1 }),
    () => 0.7,
  );
  assert.deepEqual(
    card.lines.map((l) => l.roll.label),
    ["1d20+5 ADV", "1d8+3"],
  );
  assert.equal(card.targets[0].verdict, "Hit");
  const monster = {
    ...context,
    actor: { ...dragon, properties: b.instance.properties },
    token: b,
  };
  const rend = discover(monster).find((x) => x.name === "Rend");
  let calls = 0;
  const r = execute(
    monster,
    { action: rend.id, config: {}, targets: [a.id] },
    () => {
      calls++;
      return 0;
    },
  );
  assert.equal(calls, 1);
  assert.equal(r.card.targets[0].verdict, "Miss");
  assert.equal(amount(r.card), 0);
  rollDeferredDamage(r.card, () => 0);
  assert.throws(() => rollDeferredDamage(r.card));
  assert.deepEqual(
    r.card.lines.map((s) => s.roll.label),
    ["1d20+11", "2d6+6", "1d8"],
  );
  assert.equal(amount(r.card), -9);
  assert.equal(discover({ ...context, enabled: () => false }).length, 0);
  context.actor.database.entries.at(-1).values["local.equipped"] = false;
  assert.throws(() => execute(context, request("Warhammer")));
});
test("identical embedded spell activities appear once and manual requests cannot supply dice", () => {
  const { context, b, a } = fixture();
  const source = rows.find(
    (r) => r.kind === "npc" && r.name === "Ancient Red Dragon",
  );
  const monster = {
    ...context,
    token: b,
    actor: {
      ...context.actor,
      typeId: "five.npc",
      semanticKey: source.id,
      properties: b.instance.properties,
    },
  };
  const spells = discover(monster).filter((a) => a.name === "Scorching Ray");
  assert.equal(spells.length, 1);
  const { card, changed } = execute(monster, {
    action: spells[0].id,
    config: { manual: true },
    targets: [a.id],
    lines: [{ role: "damage" }],
  });
  assert(!changed);
  assert.equal(card.lines.length, 0);
  assert.match(card.note, /fiery rays/);
});
test("a defender can use the package response to roll a save without modifying the attack", () => {
  const { world, request, send, a } = fixture();
  send(player, {
    ...request("Fireball", { ability: "wis", level: 3 }),
    point: { x: a.x, y: a.y },
  });
  const card = world.feed.at(-1).card;
  send(player, {
    ...request("Warhammer", { mode: -1 }),
    action: card.response.id,
  });
  const save = world.feed.at(-1).card;
  assert.match(save.lines[0].roll.label, /DIS$/);
  assert.deepEqual(
    save.targets.map((t) => t.id),
    [a.id],
  );
  assert.equal(card.targets[0].applied, undefined);
});
test("server rebuilds action, conceals hidden targets and applies a result to one instance once", () => {
  const { a, b, c, world, request, send, scene } = fixture();
  const m = { ...request("Warhammer"), roll: { total: 99999 }, audience: "gm" };
  assert.throws(() => send(other, m));
  assert.throws(() => send({ role: "spectator", id: player.id }, m));
  assert.throws(() => send(player, { ...m, token: b.id }));
  assert.throws(() => send(player, { ...m, action: "unknown" }));
  const [first, second, third] = world.boards[0][1].tokens;
  third.hidden = true;
  assert.throws(() => send(player, { ...m, targets: [c.id] }));
  send(player, m);
  const entry = world.feed.at(-1);
  if (entry.card.deferredDamage)
    send(gm, { op: "rollDamage", entry: entry.id });
  const delta = amount(entry.card);
  assert.match(entry.card.targets[0].verdict, /Hit|Miss|Critical/);
  assert.equal(
    project(world, player).feed.at(-1).card.targets[0].verdict,
    undefined,
  );
  assert(delta >= -11 && delta <= -4);
  assert.equal(project(world, other).feed.length, 0);
  const effect = {
    op: "applyEffect",
    board: scene.boardId,
    token: b.id,
    entry: entry.id,
  };
  assert.throws(() => send(player, effect));
  assert.throws(() => send(gm, { ...effect, token: c.id }));
  send(gm, effect);
  assert.equal(second.instance.properties["standard.hp"], 195 + delta);
  assert.equal(third.instance.properties["standard.hp"], 195);
  assert.throws(() => send(gm, effect));
  second.hidden = true;
  assert.equal(project(world, player).feed.length, 0);
});
test("upcasting consumes an available slot exactly once, manual use is free, blind cards remain private", () => {
  const { pc, world, request, send } = fixture();
  const spell = {
    ...request("Cure Wounds", { level: 2, ability: "wis" }),
    audience: "blind",
  };
  send(player, spell);
  assert.equal(project(world, player).feed.length, 0);
  const card = project(world, gm).feed.at(-1).card;
  assert.equal(card.lines[0].roll.label, "4d8+4");
  assert(amount(card) > 0);
  assert.throws(() => send(player, spell));
  send(player, { ...spell, config: { manual: true } });
  assert.equal(world.feed.at(-1).card.lines.length, 0);
  const data = readSheet(
    { docs: new Map(world.documents) },
    world.pages.find((p) => p.id === pc.id),
  );
  assert.deepEqual(slots(data).counts[1], [0, 1]);
});
test("area targeting is recomputed from visible tokens, ignoring claimed target IDs", () => {
  const { a, b, c, world, request, send } = fixture();
  world.boards[0][1].tokens[2].hidden = true;
  send(player, {
    ...request("Fireball", { ability: "wis", level: 3 }),
    point: { x: 40, y: 40 },
    targets: [c.id],
  });
  const card = world.feed.at(-1).card;
  assert.deepEqual(
    card.targets.map((t) => t.id),
    [a.id, b.id],
  );
  assert.match(card.note, /DEX save DC 14/);
  assert.equal(card.response.id, "five.revised:dexSave");
  assert(!JSON.stringify(project(world, other).feed).includes(c.id));
});
test("action messages cannot override dice, use disabled rules or spend slots with invalid settings", () => {
  const { world, request, send } = fixture();
  const req = request("Warhammer");
  for (const config of [
    { mode: 2 },
    { level: 1 },
    { ability: "cha" },
    { modifier: 1000 },
    { manual: "yes" },
  ]) {
    assert.throws(() => send(player, { ...req, config }));
  }
  world.disabled = ["five.revised"];
  assert.throws(() => send(player, req));
  assert.equal(world.feed?.length ?? 0, 0);
});
test("visible package descriptions contain no raw lookups or activity identifiers", () => {
  for (const r of rows)
    assert.doesNotMatch(
      r.text + JSON.stringify(r.fields),
      /\[\[|lookup @|activity=|\[External reference\]/i,
      r.name,
    );
});

test("acting survives selection and a direct invocation overrides the selected recipient for one attack", () => {
  const { a, b, c, context, request } = fixture();
  const acting = new Acting();
  const actor = () =>
    acting.resolve(undefined, context.board.tokens, () => true);
  assert.equal(actor(), undefined);
  acting.toggle(a);
  const selected = [b];
  const attack = discover(context).find(
    (action) => action.name === "Warhammer",
  );
  assert.ok(matchesIntent(attack, "attack"));
  assert.equal(matchesIntent(attack, "cast"), false);
  const intent = (subject) =>
    recipients(attack.target, actor(), selected, subject);
  assert.deepEqual(intent(), [b]);
  const req = { ...request("Warhammer"), targets: intent(c).map((t) => t.id) };
  const { card } = execute(context, req);
  assert.equal(card.targets[0].instance, c.instance.id);
  assert.deepEqual(intent(), [b]);
  assert.deepEqual(selected, [b]);
  assert.equal(actor(), a);
  assert.deepEqual(recipients("single", actor(), selected, c, [a]), [a]);
  assert.deepEqual(recipients("self", actor(), selected, c), [a]);
  assert.deepEqual(recipients("none", actor(), selected, c), []);
  assert.deepEqual(recipients("single", actor(), selected, a), [b]);
  assert.deepEqual(recipients("single", actor(), [b, c]), []);
  assert.deepEqual(recipients("multiple", actor(), [a, b, c]), [b, c]);
  assert.deepEqual(recipients("area", actor(), selected), []);
});

test("automatic turns honor player ownership and token control, independent of side or NPC type", () => {
  const { world, a, b, c, scene } = fixture();
  const projection = () =>
    project(world, gm, [player, gm, other]).boards[0][1].tokens;
  const state = new Acting();
  const event = { id: "rounds", phase: "running", round: 1, current: b.id };
  const actor = () => state.resolve(event, projection(), () => true)?.id;
  assert.equal(actor(), b.id);
  state.toggle(c);
  assert.equal(actor(), c.id);
  state.toggle(c);
  assert.equal(actor(), b.id);
  state.toggle(c);
  event.current = a.id;
  assert.equal(actor(), undefined);
  world.controls.push({ board: scene.boardId, token: a.id, user: "gm" });
  assert.equal(actor(), a.id);
  world.controls.push({ board: scene.boardId, token: b.id, user: player.id });
  event.current = b.id;
  assert.equal(actor(), undefined);
  event.current = c.id;
  assert.equal(actor(), c.id);
  state.toggle(a);
  assert.equal(
    state.resolve(event, projection(), (t) => t.id !== a.id)?.id,
    c.id,
  );
  state.toggle(a);
  assert.equal(
    state.resolve(undefined, projection(), () => true),
    undefined,
  );
  assert.equal(state.override(), undefined);
  assert.ok(
    project(world, player, [player, gm]).boards[0][1].tokens.every(
      (t) => !("playerControlled" in t),
    ),
  );
});

test("hosted area review rejects movement and turn changes, and repeat confirmation spends once", () => {
  const { world, request, send, a, b, c } = fixture();
  const cast = {
    ...request("Fireball", { ability: "wis", level: 3 }),
    point: { x: a.x, y: a.y },
    targets: [a.id, b.id, c.id],
    turn: "",
    castId: "review-one",
  };
  const board = world.boards[0][1],
    last = board.tokens[2],
    x = last.x;
  last.x = 2000;
  assert.throws(() => send(player, cast), /Area changed/);
  last.x = x;
  assert.throws(() => send(player, { ...cast, turn: "stale" }), /Turn changed/);
  send(player, cast);
  send(player, cast);
  assert.equal(world.feed.filter((e) => e.castId === cast.castId).length, 1);
  assert.throws(() => send(player, { ...cast, castId: "another" }), /No slots/);
});
test("an actual 5e cone uses current caster orientation, not a supplied recipient list", () => {
  const { context, b, a } = fixture();
  const monster = {
    ...context,
    token: b,
    actor: {
      ...context.actor,
      typeId: "five.npc",
      semanticKey: rows.find(
        (r) => r.kind === "npc" && r.name === "Adult Red Dragon",
      ).id,
      properties: b.instance.properties,
    },
  };
  const breath = discover(monster).find((x) => x.name === "Fire Breath");
  assert.equal(breath.area.shape, "cone");
  const cast = {
    action: breath.id,
    config: {},
    point: { x: a.x, y: a.y },
    targets: [b.id],
  };
  assert.deepEqual(
    execute(monster, cast).card.targets.map((t) => t.id),
    [a.id],
  );
  assert.throws(
    () => execute({ ...monster, token: undefined }, cast),
    /valid targets/,
  );
});

test("damage override uses stored steps, respects hidden verdicts and cannot replay", (t) => {
  const { world, send, request } = fixture();
  t.mock.method(Math, "random", () => 0);
  send(player, request("Warhammer"));
  const entry = world.feed.at(-1);
  assert.equal(entry.card.lines.length, 1);
  const m = { op: "rollDamage", entry: entry.id, expr: "100d100" };
  assert.throws(() => send(other, m));
  assert.throws(() => send(player, m));
  send(gm, m);
  assert.equal(amount(entry.card), -4);
  assert.throws(() => send(gm, m));
});
