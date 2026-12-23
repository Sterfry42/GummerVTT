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
    p = w.create("five.pc", "Ada", null),
    d = readSheet(w, p);
  Object.assign(d.properties, {
    "five.class": "Fighter",
    "five.subclass": "Champion",
    "five.level": 1,
  });
  writeSheet(w, p, d);
  const names = () => features(rows, readSheet(w, p)).map((r) => r.name);
  assert(names().includes("Second Wind"));
  assert(!names().includes("Improved Critical"));
  d.properties["five.level"] = 3;
  writeSheet(w, p, d);
  assert(names().includes("Improved Critical"));
  assert.equal(proficiency(5), 3);
  assert.equal(modifier(9), -1);
});
test("disabling the package removes its creation types", () => {
  const w = new Workspace();
  w.layout.disabled = { "": [pkg] };
  assert(!creationTypes(w).some(([id]) => id.startsWith("five.")));
});
