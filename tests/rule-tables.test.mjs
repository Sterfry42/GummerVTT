import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Workspace } from "../src/storage.ts";
import { materialize, key, features } from "../src/packages/revised.ts";
import { setRecords } from "../src/packages/fiveActions.ts";
import {
  composition,
  trainingChoices,
  prefix,
  progression,
} from "../src/packages/components.ts";
import { fromPage } from "../src/packages/ruleTables.ts";
import { trained, slots } from "../src/packages/pc.ts";
import { addMember, link, removeEntry } from "../src/membership.ts";
import { discover } from "../src/actions.ts";
import {
  readSheet,
  writeSheet,
  table,
  words,
  lostBinding,
} from "../src/sections.ts";
import { definition } from "../src/packages/registry.ts";

const rows = JSON.parse(
  gunzipSync(
    Buffer.from(readFileSync("src/packages/revised.txt", "utf8"), "base64"),
  ),
);
setRecords(rows);
const find = (name, kind) =>
  rows.find((x) => x.name === name && x.kind === kind);
function edit(doc, heading, column, value, i = 1) {
  const rows = table(doc, heading).content;
  const index = rows[0].content.findIndex((c) => words(c) === column);
  assert(index >= 0, column);
  rows[i].content[index].content[0].content = [{ type: "text", text: value }];
}
function player() {
  const w = new Workspace(),
    pc = w.create("five.pc", "Steven", null);
  const read = () => readSheet(w, pc);
  return {
    w,
    pc,
    read,
    add: (name, kind, n = 1) =>
      link(pc.database, prefix + find(name, kind).id, { "local.level": n }),
    actions: () =>
      discover({
        actor: read(),
        enabled: () => true,
        read: (id) => w.pages.get(id),
      }),
  };
}
test("a customized Cone changes targeting, save and damage on an instance without altering the package", () => {
  const { w, pc, read, actions } = player();

  const hero = read(),
    available = slots(hero);
  available.counts[4] = [1, 1];
  available.store();
  writeSheet(w, pc, hero);
  const original = find("Cone of Cold", "spell"),
    copy = w.duplicate(materialize(w, original));
  const sheet = readSheet(w, copy);
  sheet.title = "Cone of Embers";
  sheet.properties[key("damage")] = "5d10 fire";
  writeSheet(w, copy, sheet);
  const doc = w.docs.get(copy.id);
  edit(doc, "Targeting", "Size", "30");
  edit(doc, "Abilities", "Save", "dex");
  const row = addMember(
    w,
    pc.database,
    copy.id,
    { "local.prepared": true },
    "instance",
  );
  assert(row.instance);
  const cast = actions().find((a) => a.name === "Cone of Embers");
  assert.match(cast.detail, /30 ft cone/);
  assert.equal(cast.response.id, "dexSave");
  const plan = cast.plan({ ability: "int", level: 5 });
  assert.match(plan.steps[0].expr, /^5d10/);
  assert.match(plan.steps[0].label, /fire/);
  assert.equal(original.activities[0].size, 60);
  assert.equal(original.activities[0].save, "con");
  const changed = structuredClone(doc);
  edit(changed, "Targeting", "Size", "Radius", 0);
  assert.match(lostBinding(doc, changed, definition(copy).sheet), /Targeting/);
});
test("a weapon keeps its dice on creation and through repeated reads", () => {
  const { w, pc, actions } = player();
  const item = materialize(w, find("Longsword", "weapon")),
    sheet = readSheet(w, item);
  sheet.properties[key("damage")] = "3d6";
  writeSheet(w, item, sheet);
  const row = addMember(
    w,
    pc.database,
    item.id,
    { "local.equipped": true },
    "instance",
  );
  for (let i = 0; i < 2; i++) {
    assert.equal(readSheet(w, row.instance).properties[key("damage")], "3d6");
    assert.match(
      actions()
        .find((a) => a.name === "Longsword")
        .plan({})
        .steps.at(-1).expr,
      /^3d6/,
    );
  }
});
test("Sage changes Wizard choices and Scholar eligibility without persisting automatic training", () => {
  const { w, pc, add, read } = player();
  const wizard = add("Wizard", "class", 2),
    sage = add("Sage", "background");
  const hero = read(),
    options = trainingChoices(hero);
  assert.deepEqual(options.find((c) => c.mode === "expertise").eligible, [
    "Arcana",
    "History",
  ]);
  assert(
    !options
      .find((c) => c.name === "Skill Proficiencies")
      .eligible.includes("Arcana"),
  );
  assert.equal(composition(hero).stats["Wizard · max-prepared"].value, 5);
  assert(trained(hero, "saves").has("int"));
  hero.properties[key("skills")] = "History";
  writeSheet(w, pc, hero);
  removeEntry(pc.database, sage);
  assert.deepEqual([...trained(read(), "skills")], ["history"]);
  wizard.values["local.level"] = 1;
  assert(!trainingChoices(read()).some((c) => c.mode === "expertise"));
});
test("Life Domain grants spells through a feature and respects the owning class level", () => {
  const { add, read } = player();
  const cleric = add("Cleric", "class", 2);
  add("Wizard", "class", 6);
  add("Life Domain", "subclass");
  const names = () => features(rows, read()).map((r) => r.name);
  assert(!names().includes("Aid"));
  cleric.values["local.level"] = 3;
  assert(names().includes("Aid"));
  const id = find("Aid", "spell").id;
  assert(
    [...composition(read()).rules.origins.get(id)].some((s) =>
      s.includes("Life Domain Spells"),
    ),
  );
  const wizard = find("Wizard", "class");
  const loop = progression(
    [
      {
        type: "five.class",
        title: "Cycle",
        entry: { values: {} },
        record: { ...wizard, tables: {}, grants: [[1, wizard.id]] },
      },
    ],
    1,
  );
  assert.match(loop.warnings[0], /Circular/);
});
test("source-defined measurements, effects, references and recharge survive conversion", () => {
  assert.equal(
    find("Magic Missile", "spell").activities[0].count,
    "2 + @item.level",
  );
  assert(
    find("Bless", "spell").tables.Modifiers.some(
      (row) => row.Target === "Saving throws" && row.Value === "1d4",
    ),
  );
  assert.equal(
    find("Longsword", "weapon").tables["Weapon options"][0].Damage,
    "1d10",
  );
  const staff = rows.find((r) => r.name === "Staff of the Magi");
  assert(
    staff.tables.Spells.some(
      (s) =>
        s.Spell === find("Fireball", "spell").id &&
        s.Level === "7" &&
        s.Cost.startsWith("7 "),
    ),
  );
  const dragon = find("Adult Red Dragon", "npc");
  const breath = dragon.activities.find((a) => a.name === "Fire Breath");
  assert.equal(breath.dc, "con");
  assert.match(breath.text, /DC 21/);
  assert.equal(breath.recovery, "recharge 5");
});

test("Notebook round trip preserves action targeting and roll inputs across the entire bundle", () => {
  for (const record of rows) {
    if (!record.activities?.length) continue;
    const w = new Workspace(),
      page = materialize(w, record);
    const projected = fromPage(readSheet(w, page), record);
    const inputs = (a) => ({
      distance: a.distance || null,
      save: a.save || null,
      dc: a.dc || null,
      shape: a.shape || null,
      size: a.size || null,
      manual: a.manual,
      ability: a.ability || null,
      multiple: a.multiple,
      selfOnly: a.selfOnly,
      bonus: a.extra || 0,
      parts: a.parts.map((p) => [
        p.count,
        p.sides,
        p.bonus,
        p.mod,
        p.type,
        p.scale || 0,
      ]),
    });
    assert.deepEqual(
      projected.activities.map(inputs),
      record.activities.map(inputs),
      record.id,
    );
  }
});
