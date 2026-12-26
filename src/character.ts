import { types } from "./packages/registry";
import { isType } from "./packages/policy";
import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import { abilities, key, features, proficiency } from "./packages/revised";
import { bonus, healthChange, skills, slots, trained } from "./packages/pc";
import {
  readSheet,
  writeSheet,
  portrait,
  rowsOf,
  section,
  words,
} from "./sections";
import { adjustItem } from "./entities";
import { url } from "./view";
import { recordRoll } from "./chat";
import { roll } from "./dice";
import { browse, builder, library } from "./fiveUI";
import "./character.css";

function node<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  text = "",
  cls = "",
) {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  host.append(n);
  return n;
}
function btn(host: HTMLElement, text: string, click: () => void, title = text) {
  const b = node(host, "button", text);
  b.type = "button";
  b.onclick = click;
  b.title = title;
  b.ariaLabel = title;
  return b;
}
const signed = (n: number) => (n >= 0 ? "+" + n : String(n));
const inv = "standard.inventory";
// Keep executable presentation hooks outside serializable campaign templates.
types.get("five.pc")!.sheet!.open = characterSheet;
types.get("five.pc")!.sheet!.adjustHealth = healthChange;
export function characterSheet(
  w: Workspace,
  p: Page,
  refresh: () => void,
  sharedRoll?: (
    expr: string,
    mode: number,
    caption?: string,
    actor?: string,
  ) => void,
) {
  sharedRoll ??= w.remote?.roll;
  const d = node(document.body, "dialog", "", "folio");
  d.dataset.page = p.id;
  d.onclose = () => {
    d.remove();
    refresh();
  };
  const header = node(d, "div", "", "f-head");
  const art = portrait(w, p);
  if (art) node(header, "img").src = url(art);
  else node(header, "b", p.title.slice(0, 1).toUpperCase(), "sigil");
  const identity = node(header, "div");
  const name = node(identity, "h2"),
    line = node(identity, "small");
  const editable = w.editable(p);
  if (editable) btn(header, "Advance", () => void builder(w, () => draw(), p));
  btn(header, "×", () => d.close(), "Close character sheet");
  const tabs = node(d, "div", "", "f-tabs");
  const body = node(d, "div", "", "f-body");
  const result = node(d, "div", "Select a modifier to roll.", "f-result");
  if (!editable) result.textContent = "View only";
  result.setAttribute("aria-live", "polite");
  let tab = "Overview",
    mode = 0;
  const data = () => readSheet(w, p);
  function save(page: Page) {
    if (!w.editable(p)) return;
    writeSheet(w, p, page);
    w.commit(p);
  }
  function rerender(page: Page) {
    save(page);
    draw();
  }
  function test(label: string, mod: number) {
    if (sharedRoll) {
      sharedRoll("d20" + signed(mod), mode, label, p.id);
      return;
    }
    const a = roll("d20").total,
      b = mode ? roll("d20").total : a;
    const die = mode > 0 ? Math.max(a, b) : Math.min(a, b);
    recordRoll(
      {
        label:
          "d20" + signed(mod) + (mode > 0 ? " ADV" : mode < 0 ? " DIS" : ""),
        values: mode ? [a, b] : [a],
        total: die + mod,
      },
      label,
      p.title,
    );
    result.textContent =
      label +
      "   ·   " +
      (mode ? "[" + a + ", " + b + "]" : a) +
      " " +
      signed(mod) +
      "   =   " +
      (die + mod);
  }
  function draw() {
    const old = body.scrollTop;
    const pc = data(),
      v = (k: string) =>
        pc.properties[
          ["conditions", "temp"].includes(k) ? "standard." + k : key(k)
        ],
      num = (k: string) => Number(v(k) ?? 0);
    name.textContent = pc.title;
    line.textContent = [
      "Level " + v("level"),
      v("race"),
      v("class"),
      v("subclass"),
      v("background"),
    ]
      .filter(Boolean)
      .join("  ·  ");
    tabs.replaceChildren();
    body.replaceChildren();
    for (const label of [
      "Overview",
      "Skills",
      "Spells",
      "Gear",
      "Features",
      "Notes",
    ]) {
      const b = btn(tabs, label, () => {
        tab = label;
        body.scrollTop = 0;
        draw();
      });
      b.setAttribute("aria-pressed", String(tab === label));
    }
    const toolbar = node(body, "div", "", "f-line");
    node(toolbar, "strong", "Proficiency +" + proficiency(num("level")));
    const select = node(toolbar, "select");
    select.ariaLabel = "Roll mode";
    for (const [i, t] of ["Normal", "Advantage", "Disadvantage"].entries())
      select.add(new Option(t, String([0, 1, -1][i])));
    select.value = String(mode);
    select.onchange = () => (mode = Number(select.value));
    const group = (title: string) => {
      const block = node(body, "div", "", "f-block");
      node(block, "h3", title);
      return block;
    };
    function field(host: HTMLElement, k: string, label: string, number = true) {
      const wrap = node(host, "label", label),
        input = node(wrap, number ? "input" : "textarea");
      if (number) input.setAttribute("type", "number");
      input.value = String(v(k) ?? "");
      input.ariaLabel = label;
      input.disabled = v(k) === undefined;
      input.onchange = () => {
        pc.properties[
          ["conditions", "temp"].includes(k) ? "standard." + k : key(k)
        ] = number ? Number(input.value) : input.value;
        save(pc);
        if (number) {
          const meter = body.querySelector("progress");
          if (meter) {
            meter.max = Math.max(1, num("max"));
            meter.value = num("hp");
          }
        }
      };
    }
    function toggle(host: HTMLElement, group: string, id: string) {
      const box = node(host, "input");
      box.type = "checkbox";
      box.ariaLabel =
        "Proficient in " + id + (group === "saves" ? " save" : "");
      const list = trained(pc, group);
      box.checked = list.has(id.toLowerCase());
      box.onchange = () => {
        if (box.checked) list.add(id.toLowerCase());
        else list.delete(id.toLowerCase());
        pc.properties[key(group)] = [...list].join(", ");
        rerender(pc);
      };
    }
    function reference(
      host: HTMLElement,
      title: string,
      text: string,
      damage = "",
    ) {
      const entry = node(host, "details");
      node(entry, "summary", title);
      if (editable)
        for (const dice of damage.match(/\d+d\d+(?: *[+-] *\d+)?/g) ?? [])
          btn(entry, "Roll " + dice, () => {
            if (sharedRoll) {
              sharedRoll(dice, 0, title, p.id);
              return;
            }
            try {
              const r = roll(dice),
                total = r.total;
              recordRoll(r, title, p.title);
              result.textContent = title + " · " + dice + " = " + total;
            } catch {
              result.textContent = "Unsupported dice expression";
            }
          });
      node(entry, "p", text);
    }
    if (tab === "Overview") {
      const panel = node(body, "div", "", "f-overview");
      const left = node(panel, "div", "", "f-primary");
      const right = node(panel, "div", "", "f-secondary");
      const row = node(right, "div", "", "f-stats");
      for (const [k, label] of [
        ["hp", "HP"],
        ["max", "Max HP"],
        ["temp", "Temp HP"],
        ["ac", "AC"],
        ["speed", "Speed"],
      ])
        field(row, k, label);
      const meter = node(right, "progress");
      meter.max = Math.max(1, num("max"));
      meter.value = num("hp");
      meter.ariaLabel = "Hit points";
      const combat = node(right, "div", "", "f-line");
      const amount = node(combat, "input");
      amount.type = "number";
      amount.min = "1";
      amount.value = "1";
      amount.ariaLabel = "HP amount";
      for (const [label, m] of [
        ["Damage", -1],
        ["Heal", 1],
      ] as const)
        btn(combat, label, () => {
          if (!amount.value || !amount.checkValidity()) return;
          healthChange(pc, m * amount.valueAsNumber);
          rerender(pc);
        });
      btn(combat, "Initiative " + signed(bonus(pc, "dex")), () =>
        test("Initiative", bonus(pc, "dex")),
      );
      const grid = node(left, "div", "", "f-abilities");
      for (const k of abilities) {
        const tile = node(grid, "div");
        const title = k.toUpperCase();
        node(tile, "small", title);
        btn(
          tile,
          signed(bonus(pc, k)),
          () => test(title, bonus(pc, k)),
          title + " check",
        );
        node(tile, "strong", String(v(k)));
        const save = node(tile, "div");
        toggle(save, "saves", k);
        btn(
          save,
          "Save " + signed(bonus(pc, k, "save")),
          () => test(title + " save", bonus(pc, k, "save")),
          title + " save",
        );
      }
      const senses = node(left, "div", "", "f-senses");
      for (const skill of ["Perception", "Investigation", "Insight"]) {
        const ability = skill === "Investigation" ? "int" : "wis";
        node(senses, "strong", String(10 + bonus(pc, ability, skill)));
        node(senses, "span", "Passive " + skill);
      }
      const death = group("Death saves");
      right.append(death);
      for (const [k, label] of [
        ["success", "Successes"],
        ["failure", "Failures"],
      ]) {
        const line = node(death, "div", "", "f-line");
        node(line, "span", label);
        for (let i = 1; i <= 3; i++)
          btn(
            line,
            i <= num(k) ? "●" : "○",
            () => {
              pc.properties[key(k)] = num(k) === i ? i - 1 : i;
              rerender(pc);
            },
            label + " " + i,
          );
      }
      node(
        death,
        "small",
        "Passive Perception   " + (10 + bonus(pc, "wis", "Perception")),
      );
      const notes = group("Status");
      right.append(notes);
      field(notes, "conditions", "Conditions", false);
      field(notes, "resources", "Class resources", false);
    }
    if (tab === "Skills") {
      const list = group("Skills · tick to add proficiency");
      for (const [k, names] of Object.entries(skills))
        for (const skill of names) {
          const row = node(list, "div", "", "f-line");
          toggle(row, "skills", skill);
          node(row, "span", skill);
          node(row, "small", k.toUpperCase());
          btn(
            row,
            signed(bonus(pc, k, skill)),
            () => test(skill, bonus(pc, k, skill)),
            skill + " check",
          );
        }
    }
    if (tab === "Spells") {
      const pool = slots(pc),
        tracker = group("Spell slots · remaining / maximum");
      for (const [i, pair] of pool.counts.entries()) {
        const row = node(tracker, "div", "", "f-line");
        node(row, "span", "Level " + (i + 1));
        btn(
          row,
          "−",
          () => {
            if (pair[0]) {
              pair[0]--;
              pool.store();
              rerender(pc);
            }
          },
          "Spend level " + (i + 1),
        );
        const remaining = node(row, "strong", String(pair[0]));
        btn(
          row,
          "+",
          () => {
            pair[0] = Math.min(pair[1], pair[0] + 1);
            pool.store();
            rerender(pc);
          },
          "Restore level " + (i + 1),
        );
        const max = node(row, "input");
        max.type = "number";
        max.min = "0";
        max.max = "99";
        max.ariaLabel = "Level " + (i + 1) + " maximum";
        max.value = String(pair[1]);
        max.onchange = () => {
          if (!max.value || !max.checkValidity()) return;
          const n = max.valueAsNumber;
          pair[0] = Math.max(0, n - pair[1] + pair[0]);
          pair[1] = n;
          pool.store();
          remaining.textContent = String(pair[0]);
          save(pc);
        };
      }
      btn(tracker, "Restore all slots", () => {
        pool.counts.forEach((pair) => (pair[0] = pair[1]));
        pool.store();
        rerender(pc);
      });
      const list = group("Known spells");
      if (editable)
        btn(
          list,
          "Find a spell",
          () => void browse(w, draw, { base: "five.spell", character: p }),
        );
      void library().then((rows) => {
        for (const spell of String(v("spells") ?? "")
          .split(/,\s*/)
          .filter(Boolean)) {
          const r = rows.find((r) => r.kind === "spell" && r.name === spell);
          reference(
            list,
            spell,
            r
              ? [r.fields.casting, r.fields.range, r.fields.duration].join(
                  " · ",
                ) +
                  "\n" +
                  r.text
              : "Custom spell",
            String(r?.fields.damage ?? ""),
          );
        }
        if (!list.querySelector("details"))
          node(list, "p", "Learn spells from the 5e compendium.");
      });
    }
    if (tab === "Gear") {
      const gear = group("Inventory · tick to equip");
      if (editable && (w.referee || w.personalParent(p.id)))
        btn(
          gear,
          "Browse equipment",
          () => void browse(w, draw, { base: "core.item", character: p }),
        );
      const choose = node(gear, "select");
      choose.ariaLabel = "Add campaign item";
      choose.add(new Option("Add campaign item…", ""));
      for (const q of w.list)
        if (isType(q.typeId, "core.item"))
          choose.add(new Option(q.title, q.id));
      choose.onchange = () => {
        if (choose.value) {
          adjustItem(pc, inv, choose.value, 1);
          rerender(pc);
        }
      };
      for (const item of rowsOf(pc)) {
        const q = w.pages.get(item.id),
          row = node(gear, "div", "", "f-line");
        const box = node(row, "input");
        box.type = "checkbox";
        box.checked = item.equipped;
        box.ariaLabel = "Equip " + q?.title;
        box.onchange = () => {
          const worn = new Set(pc.properties["standard.equipped"] as string[]);
          if (box.checked) worn.add(item.id);
          else worn.delete(item.id);
          pc.properties["standard.equipped"] = [...worn];
          save(pc);
        };
        node(row, "span", q?.title ?? "Missing item");
        const damage = q
          ? String(readSheet(w, q).properties[key("damage")] ?? "")
          : "";
        if (damage) reference(gear, damage, "Base dice only", damage);
        btn(
          row,
          "−",
          () => {
            adjustItem(pc, inv, item.id, -1);
            rerender(pc);
          },
          "Remove one " + q?.title,
        );
        node(row, "strong", String(item.quantity));
        btn(
          row,
          "+",
          () => {
            adjustItem(pc, inv, item.id, 1);
            rerender(pc);
          },
          "Add one " + q?.title,
        );
      }
    }
    if (tab === "Features") {
      const list = group("Granted features");
      void library().then((rows) => {
        for (const r of features(rows, pc)) reference(list, r.name, r.text);
        if (!list.querySelector("details"))
          node(list, "p", "Choose a class and level in Advance.");
      });
    }
    if (tab === "Notes") {
      const notes = group("Character notes");
      field(notes, "description", "Description", false);
      const back = section(w.docs.get(p.id)!, "Backstory");
      if (back) node(notes, "p", back.body.map(words).join("\n"));
      node(
        notes,
        "small",
        "Edit your full backstory and player notes in Notebook.",
      );
    }
    if (!editable)
      for (const control of body.querySelectorAll(
        "input, textarea, select, button",
      ))
        control.setAttribute("disabled", "");
    body.scrollTop = old;
  }
  draw();
  d.showModal();
}
