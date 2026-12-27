import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { Workspace } from "../src/storage.ts";
import { block, definition } from "../src/packages/registry.ts";
import { readSheet, writeSheet, captureSheet } from "../src/sections.ts";
import { materialize, pkg } from "../src/packages/revised.ts";
import { registerEntries } from "../src/library.ts";
import {
  insert,
  move,
  remove,
  migrate,
  collection,
  resolveSource,
  preview,
  selected,
  same,
} from "../src/notecards.ts";
import { prepare, apply, project } from "../server/world.mjs";

function fixture() {
  const w = new Workspace(),
    root = w.create("core.campaign", "Home", null);
  const p = w.create("core.page", "Clues", root.id);
  const h = block("heading", "Market", { level: 2 });
  w.docs.set(p.id, {
    type: "doc",
    content: [
      h,
      block("paragraph", "Three apples"),
      block("heading", "Market", { level: 2 }),
      block("paragraph", "Another shop"),
    ],
  });
  w.enterCampaign(root.id);
  return { w, p, h, root };
}
test("whole pages, repeated heading names, deliberate copies and removal", () => {
  const { w, p, h } = fixture(),
    cards = [];
  const a = insert(cards, { page: p.id }),
    b = insert(cards, { page: p.id, blockId: h.attrs.id });
  assert.notEqual(a, b);
  assert.equal(insert(cards, { ...b, heading: "renamed" }), b);
  assert(!same(b, { page: p.id, blockId: "other", heading: "Market" }));
  b.fields = ["excerpt"];
  b.width = 2;
  const copy = insert(cards, b, 0, b);
  assert.notEqual(copy.id, b.id);
  assert.equal(copy.width, 2);
  copy.fields.pop();
  assert.deepEqual(b.fields, ["excerpt"]);
  move(cards, b, 0);
  assert.deepEqual(cards, [b, copy, a]);
  remove(cards, b);
  assert.deepEqual(cards, [copy, a]);
  assert(w.pages.has(p.id));
});
test("legacy pins migrate once in order, respecting campaign scope and panel folding", () => {
  const { w, p, h } = fixture(),
    l = w.layout;
  const other = w.create("core.campaign", "Another", null);
  const key = w.scope + ":pin:" + JSON.stringify([p.id, "Market"]);
  l.panels = { [key]: { collapsed: true } };
  l.pins = [
    { page: p.id, heading: "Market" },
    { page: p.id },
    { page: p.id, blockId: h.attrs.id, heading: "Old" },
    { page: other.id },
  ];
  const cards = migrate(w);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].blockId, h.attrs.id);
  assert.equal(cards[0].folded, true);
  assert(!l.panels[key]);
  assert.deepEqual(l.pins, [{ page: other.id }]);
  const snapshot = structuredClone(cards);
  assert.deepEqual(migrate(w), snapshot);
  assert.equal(collection(l, "someone", w.scope).length, 0);
  assert.equal(collection(l, w.user, other.id).length, 0);
  assert(!JSON.stringify(w.campaignSnapshot(w.scope)).includes(cards[0].id));
});
test("heading boundaries, text fallback, renames and deletion never retarget a stable ID", () => {
  const { w, p, h } = fixture();
  const ref = { page: p.id, blockId: h.attrs.id, heading: "Market" };
  assert.equal(
    resolveSource(w, { page: p.id, heading: "market" }).text,
    "Three apples",
  );
  h.content[0].text = "Square";
  assert.equal(resolveSource(w, ref).title, "Square");
  w.docs.get(p.id).content[1].content[0].text = "Fresh pears";
  assert.equal(resolveSource(w, ref).text, "Fresh pears");
  w.docs.get(p.id).content.shift();
  assert.equal(resolveSource(w, ref), undefined);
  p.typeId = "missing.type";
  p.title = "Fruit";
  const r = resolveSource(w, { page: p.id });
  assert.equal(r.title, "Fruit");
  assert.match(preview(r, { page: p.id })[0].value, /Fresh pears/);
  w.remove(p);
  assert.equal(resolveSource(w, { page: p.id }), undefined);
});
test("card order, dimensions, collapse and ordered fields persist through IndexedDB", async () => {
  globalThis.indexedDB = new IDBFactory();
  const w = new Workspace();
  await w.open();
  w.enterCampaign(w.campaigns[0].id);
  const cards = migrate(w);
  const first = insert(cards, { page: w.active.id });
  Object.assign(first, {
    width: 3,
    height: 4,
    folded: true,
    fields: ["b", "a"],
  });
  insert(cards, { page: w.scope }, 0);
  w.commit();
  await w.flush();
  const other = new Workspace();
  await other.open();
  other.enterCampaign(w.scope);
  assert.deepEqual(migrate(other), cards);
  assert.deepEqual(selected([{ id: "a" }, { id: "b" }, { id: "c" }], first), [
    { id: "b" },
    { id: "a" },
  ]);
});
test("package previews derive from live data, exclude missing values and stay outside templates", () => {
  const { w } = fixture(),
    p = w.create("five.pc", "Aster", w.scope),
    s = { page: p.id };
  const detail = (id) =>
    preview(resolveSource(w, s), s).find((f) => f.id === id)?.value;
  const data = readSheet(w, p);
  data.properties["five.wis"] = 16;
  data.properties["five.skills"] = "Perception";
  data.properties["standard.hp"] = 4;
  writeSheet(w, p, data);
  assert.equal(detail("five.passive"), "15");
  assert.equal(detail("standard.hp"), "4");
  data.properties["standard.hp"] = 0;
  writeSheet(w, p, data);
  assert.equal(detail("standard.hp"), "0");
  assert.doesNotThrow(() =>
    structuredClone(
      captureSheet(w.docs.get(p.id), definition(p).sheet, "Custom"),
    ),
  );
});
test("read-only package IDs never copy into the campaign and disappear when disabled", () => {
  const { w } = fixture(),
    source = new Workspace(),
    id = "pkg:test:fire",
    s = { page: id };
  const page = materialize(source, {
    id,
    kind: "spell",
    name: "Fire",
    text: "Warm",
    fields: { level: 3, range: "30 feet" },
  });
  registerEntries([
    {
      id,
      packageId: pkg,
      title: page.title,
      group: "Spells",
      preview: () => ({ workspace: source, page }),
      copy: () => assert.fail(),
    },
  ]);
  const size = w.pages.size;
  assert.equal(
    preview(resolveSource(w, s), s).find((f) => f.id === "five.range").value,
    "30 feet",
  );
  assert.equal(w.pages.size, size);
  w.layout.disabled = { [w.scope]: [pkg] };
  assert.equal(resolveSource(w, s), undefined);
});
test("server projections omit GM blocks and revocation invalidates even a retained local page", () => {
  const { w, p, root } = fixture(),
    player = { id: "p", role: "player" },
    gm = { id: "g", role: "gm" };
  w.docs
    .get(p.id)
    .content.push(
      block("gmSection", "", {}, [block("paragraph", "Hidden treasure")]),
    );
  const world = prepare(w.campaignSnapshot(root.id)),
    client = new Workspace();
  const share = (right) => {
    apply(world, gm, { op: "share", user: player.id, page: p.id, right }, [
      gm,
      player,
    ]);
    return project(world, player);
  };
  const state = share("view");
  client.pages = new Map(state.pages.map((p) => [p.id, p]));
  client.docs = new Map(state.documents);
  const ref = { page: p.id };
  assert(!resolveSource(client, ref).text.includes("Hidden treasure"));
  client.referencePages = new Set(share("none").pages.map((p) => p.id));
  assert.equal(resolveSource(client, ref), undefined);
  client.referencePages = undefined;
  client.pages.get(p.id).boardOnly = true;
  assert.equal(resolveSource(client, ref), undefined);
});
