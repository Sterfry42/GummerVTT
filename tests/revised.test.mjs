import { link } from "../src/membership.ts";
import { setRecords } from "../src/packages/fiveActions.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { Workspace } from "../src/storage.ts";
import { creationTypes } from "../src/catalog.ts";
import {
  materialize,
  features,
  key,
  modifier,
  proficiency,
  pkg,
} from "../src/packages/revised.ts";
import { writeSheet, readSheet } from "../src/sections.ts";
import { bind } from "../src/entities.ts";
const rows = JSON.parse(
  gunzipSync(
    Buffer.from(readFileSync("src/packages/revised.txt", "utf8"), "base64"),
  ),
);
const get = (name) => rows.find((r) => r.name === name);
test("release snapshot has distinct references and document-backed spells", () => {
  assert.equal(new Set(rows.map((x) => x.id)).size, rows.length);
  const w = new Workspace(),
    p = materialize(w, get("Fireball"));
  assert.equal(readSheet(w, p).properties[key("damage")], "8d6 fire");
  assert.equal(readSheet(w, p).properties[key("level")], 3);
  assert.equal(
    readSheet(w, p).properties[key("description")],
    get("Fireball").text,
  );
  assert.equal(p.properties[key("damage")], undefined);
});
test("monster placements have independent hit points", () => {
  const w = new Workspace(),
    p = materialize(w, get("Goblin Warrior")),
    a = {},
    b = {};
  bind(w, a, p);
  bind(w, b, p);
  a.instance.properties[key("hp")] = 0;
  assert.equal(b.instance.properties[key("hp")], 10);
  assert.equal(readSheet(w, p).properties[key("hp")], 10);
});
test("level and subclass grants follow notebook edits", () => {
  const w = new Workspace(),
    p = w.create("five.pc", "Ada", null);
  setRecords(rows);
  const [fighter] = ["Fighter", "Champion"].map((name, i) =>
    link(
      p.database,
      "pkg:five.revised:" +
        rows.find((r) => r.name === name && r.kind === ["class", "subclass"][i])
          .id,
    ),
  );
  const names = () => features(rows, readSheet(w, p)).map((r) => r.name);
  assert(names().includes("Second Wind"));
  assert(!names().includes("Improved Critical"));
  fighter.values["local.level"] = 3;
  assert(names().includes("Improved Critical"));
  assert.equal(proficiency(5), 3);
  assert.equal(modifier(9), -1);
});
test("disabling the package removes its creation types", () => {
  const w = new Workspace();
  w.layout.disabled = { "": [pkg] };
  assert(!creationTypes(w).some(([id]) => id.startsWith("five.")));
});
import {
  bonus,
  healthChange,
  slots,
  startingSaves,
} from "../src/packages/pc.ts";
test("sheet damage exhausts temporary HP before HP and healing from zero clears saves", () => {
  const w = new Workspace(),
    p = w.create("five.pc", "Ada", null),
    d = readSheet(w, p);
  d.properties["standard.temp"] = 4;
  healthChange(d, -6);
  assert.equal(d.properties["standard.hp"], 8);
  healthChange(d, -20);
  assert.equal(d.properties["standard.hp"], 0);
  d.properties["five.failure"] = 2;
  healthChange(d, 20);
  assert.equal(d.properties["standard.hp"], 10);
  assert.equal(d.properties["five.failure"], 0);
});
test("slot counters and training round trip through the character document", () => {
  const w = new Workspace(),
    p = w.create("five.pc", "Ada", null),
    d = readSheet(w, p);
  Object.assign(d.properties, {
    "five.slots": "Arcane recovery",
    "five.level": 5,
    "five.saves": startingSaves.Fighter,
    "five.skills": "Stealth, Athletics",
  });
  const pool = slots(d);
  pool.counts[0] = [2, 4];
  pool.store();
  writeSheet(w, p, d);
  const loaded = readSheet(w, p);
  assert.deepEqual(slots(loaded).counts[0], [2, 4]);
  assert.match(loaded.properties["five.slots"], /^Arcane recovery/);
  assert.equal(bonus(loaded, "str", "save"), 3);
  assert.equal(bonus(loaded, "dex", "save"), 0);
  assert.equal(bonus(loaded, "str", "Athletics"), 3);
});
