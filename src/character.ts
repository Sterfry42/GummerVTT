import { lineageIds } from "./packages/choices";
import { editArtwork } from "./artworkUI";
import { contextMenu, resolve } from "./commands";
import {
  composition,
  prefix,
  roles,
  trainingChoices,
} from "./packages/components";
import { entry } from "./library";
import { editLocal, pickEntry, rowMenu, allowDrop } from "./entryUI";
import { readBase } from "./sections";
import { blocks, statistics } from "./statistics";
import { requestCard } from "./references";
import { beginPlacement, placeable } from "./placement";
import { canAct, hasActions, sheetActions } from "./actionUI";
import { types } from "./packages/registry";
import { isType } from "./packages/policy";
import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import { abilities, key, features, proficiency } from "./packages/revised";
import {
  bonus,
  healthChange,
  skills,
  slots,
  trained,
  manualTraining,
} from "./packages/pc";
import { readSheet, writeSheet, section, words } from "./sections";

import { face } from "./identity";
import { diceTray } from "./tray";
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

// Keep executable presentation hooks outside serializable campaign templates.
types.get("five.pc")!.sheet!.open = characterSheet;
types.get("five.pc")!.sheet!.adjustHealth = healthChange;
export function characterSheet(
  w: Workspace,
  p: Page,
  refresh: () => void,
  token?: import("./model").Token,
) {
  const existing = Array.from(
    document.querySelectorAll<HTMLDialogElement>("dialog.folio[open]"),
  ).find((d) => d.dataset.page === p.id);
  if (existing) {
    existing.focus();
    return;
  }
  const d = node(document.body, "dialog", "", "folio");
  d.dataset.page = p.id;
  d.ariaLabel = p.title + " · Character sheet";
  const refreshLinked = () => {
    if (d.open && w.pages.has(p.id)) draw();
  };
  window.addEventListener("property-update", refreshLinked);
  d.onclose = () => {
    window.removeEventListener("property-update", refreshLinked);
    d.remove();
    refresh();
  };
  const header = node(d, "div", "", "f-head");
  const changeArt = () => editArtwork(w, p, draw);
  function avatar() {
    const pic = face(w, {
      page: p,
      ...(w.editable(p)
        ? { action: changeArt, title: "Edit portrait and token artwork" }
        : {}),
    });
    if (w.editable(p))
      pic.oncontextmenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        changeArt();
      };
    return pic;
  }
  header.append(avatar());
  const identity = node(header, "div");
  const name = node(identity, "h2"),
    line = node(identity, "small");
  const editable = w.editable(p);
  if (hasActions(w, p, token))
    btn(header, "Actions", () => sheetActions(w, p, token));
  const build = editable
    ? btn(header, "Build character", () => void builder(w, draw, p))
    : undefined;
  const more = btn(header, "⋯", () => {}, "More sheet actions");
  more.onclick = header.oncontextmenu = (e: MouseEvent) =>
    contextMenu(
      e,
      resolve(w, { kind: "entity", page: p, token }, [
        {
          id: "sheet.artwork",
          label: "Edit portrait & token",
          visible: () => w.editable(p),
          run: changeArt,
        },
        {
          id: "sheet.card",
          label: "Add to Notecards",
          run: () => requestCard(p.id),
        },
        {
          id: "sheet.place",
          label: "Place on board",
          visible: () => !w.owner(p.id) && placeable(w, p.typeId),
          run: () => beginPlacement(p.id),
        },
        {
          id: "sheet.notebook",
          label: "Open in Notebook",
          run: () => {
            d.close();
            window.dispatchEvent(
              new CustomEvent("follow-reference", { detail: { page: p } }),
            );
          },
        },
      ]),
    );
  btn(header, "×", () => d.close(), "Close character sheet");
  const tabs = node(d, "div", "", "f-tabs");
  const body = node(d, "div", "", "f-body");
  const result = node(d, "div", "", "f-result");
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
    const r = diceTray("d20" + signed(mod), p, mode, label);
    if (r)
      result.textContent =
        label + " · " + r.label + " [" + r.values.join(", ") + "] = " + r.total;
  }
  function draw() {
    const old = body.scrollTop;
    const pc = data(),
      v = (k: string) =>
        pc.properties[
          ["conditions", "temp"].includes(k) ? "standard." + k : key(k)
        ],
      num = (k: string) => Number(v(k) ?? 0);
    header.firstElementChild!.replaceWith(avatar());
    if (build) {
      build.textContent = v("class") ? "Edit character" : "Build character";
      build.ariaLabel = build.textContent;
      build.title = "Build character or level up";
    }
    name.textContent = pc.title;
    line.textContent = [
      "Level " + v("level"),
      composition(pc)?.parts.find((c) => lineageIds.has(c.record?.id ?? ""))
        ?.title ?? v("race"),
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
        if (abilities.includes(k)) draw();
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
      const list = manualTraining(pc, group);
      const sources = model?.rules.training.get(
        (group === "saves" ? "saves:" : "") + id.toLowerCase(),
      );
      box.checked = trained(pc, group).has(id.toLowerCase());
      if (sources) {
        box.disabled = true;
        box.title = "Granted by " + [...sources].join(", ");
      }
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
      actionable = true,
    ) {
      const entry = node(host, "details");
      node(entry, "summary", title);
      if (actionable && canAct(w, p) && title !== damage)
        btn(entry, "Use " + title, () => sheetActions(w, p, token, title));
      if (editable)
        for (const dice of damage.match(/\d+d\d+(?: *[+-] *\d+)?/g) ?? [])
          btn(entry, "Roll " + dice, () => {
            diceTray(dice, p, 0, title);
          });
      node(entry, "p", text);
    }
    const model = composition(pc);
    function source(host: HTMLElement, id: string, title: string) {
      const ref = entry(w, id),
        page = w.pages.get(id);
      if (ref) btn(host, title, () => ref.open(w, draw));
      else if (page && !page.boardOnly)
        btn(host, title, () => {
          const box = node(d, "dialog", "", "entryPicker");
          node(box, "h3", page.title);
          for (const block of w.docs.get(id)?.content ?? [])
            if (words(block)) node(box, "p", words(block));
          btn(box, "Close", () => box.close());
          box.onclose = () => box.remove();
          box.showModal();
        });
      else node(host, "span", "Unavailable");
    }
    function editOriginal(page: Page) {
      d.close();
      window.dispatchEvent(
        new CustomEvent("follow-reference", { detail: { page } }),
      );
    }
    function entries(host: HTMLElement, base: string, columns: string[]) {
      if (!model) return;
      if (editable)
        btn(
          host,
          base === "core.item"
            ? "Add item"
            : base === "five.spell"
              ? "Add spell"
              : "Add feat",
          () =>
            pickEntry(
              w,
              p,
              draw,
              undefined,
              base,
              editOriginal,
              base === "core.item" ? "five.item" : base,
            ),
        );
      for (const c of model.parts.filter((c) => isType(c.type, base))) {
        const row = node(host, "div", "", "f-line");
        const glyph = node(row, "span", c.entry.instance ? "ⓘ" : "↗");
        glyph.ariaLabel = glyph.title = c.entry.instance ? "Instance" : "Link";
        if (c.entry.instance)
          btn(row, c.title, () => editOriginal(c.entry.instance!));
        else source(row, c.entry.source, c.title);
        for (const k of columns) {
          const f = p.database!.localFields!.find((f) => f.id === "local." + k);
          if (f)
            editLocal(
              node(row, "label", f.name),
              w,
              p,
              c.entry,
              f,
              c.title,
              draw,
            );
        }
        if (c.type === "five.spell")
          node(
            row,
            "small",
            [
              c.properties["five.level"] === 0
                ? "Cantrip"
                : "Level " + c.properties["five.level"],
              c.properties["five.school"],
              c.properties["five.casting"],
              c.properties["five.range"],
            ]
              .filter(Boolean)
              .join(" · "),
          );
        const weapon =
          c.record?.kind === "weapon" ||
          c.properties["five.category"] === "Weapon";
        const available = weapon
          ? c.entry.values["local.equipped"]
          : c.type !== "five.spell" ||
            c.properties["five.level"] === 0 ||
            c.entry.values["local.prepared"];
        if (available && canAct(w, p))
          btn(row, "Use", () => sheetActions(w, p, token, c.title, c.entry.id));
        rowMenu(row, w, p, c.entry, draw, editOriginal);
        const text = String(
          c.properties["standard.description"] ?? c.record?.text ?? "",
        );
        if (text)
          reference(
            host,
            c.title + " details",
            text,
            String(c.properties["five.damage"] ?? ""),
            false,
          );
      }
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
        if (k === "ac" && model) {
          const box = node(row, "details");
          node(box, "summary", "AC " + v("ac"));
          const input = node(
            node(box, "label", "Base AC · blank for auto"),
            "input",
          );
          input.type = "number";
          input.value = String(readBase(w, p).properties[key("ac")] ?? "");
          input.onchange = () => {
            const base = readBase(w, p);
            base.properties[key("ac")] = input.value
              ? Number(input.value)
              : null;
            rerender(base);
          };
        } else field(row, k, label);
      if (model) {
        const details = node(right, "details");
        node(details, "summary", "Calculation details");
        for (const table of blocks(w.docs.get(p.id)))
          for (const [row, c] of statistics(w, table, p).results) {
            if (!row.name.trim() || row.metric) continue;
            node(details, "strong", row.name + " " + c.value);
            for (const part of c.contributions)
              node(details, "div", part.label + " " + part.value);
          }
        for (const [id, stat] of Object.entries(model.stats)) {
          node(details, "strong", id + " " + stat.value);
          for (const c of stat.contributions) {
            const line = node(details, "div", "", "f-line");
            if (c.source) source(line, c.source, c.label);
            else node(line, "span", c.label);
            node(line, "span", String(c.value));
          }
          for (const warning of stat.warnings ?? [])
            node(details, "p", warning);
        }
        const identity = node(right, "div", "", "f-line");
        for (const c of model.parts.filter((c) =>
          roles.includes(c.type.slice(5)),
        ))
          source(
            identity,
            c.entry.source,
            c.title +
              (c.type === "five.class"
                ? " " + (c.entry.values["local.level"] ?? 1)
                : ""),
          );
      }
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
          node(
            row,
            "span",
            skill +
              (model?.rules.training.has("expertise:" + skill.toLowerCase())
                ? " · Expertise"
                : ""),
          );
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
      const unused = node(tracker, "details");
      node(unused, "summary", "Unused spell levels");
      for (const [i, pair] of pool.counts.entries()) {
        const row = node(pair[1] ? tracker : unused, "div", "", "f-line");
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
      if (unused.children.length > 1) tracker.append(unused);
      else unused.remove();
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
      entries(list, "five.spell", ["prepared"]);
    }
    if (tab === "Gear") {
      const gear = group("Inventory · tick to equip");
      if (editable && (w.referee || w.personalParent(p.id)))
        btn(
          gear,
          "Browse equipment",
          () => void browse(w, draw, { base: "core.item", character: p }),
        );

      entries(gear, "core.item", ["quantity", "equipped", "attuned"]);
    }
    if (tab === "Features") {
      entries(group("Feats"), "five.feat", ["notes"]);
      if (model) {
        const choices = trainingChoices(pc);
        if (choices.length) {
          const panel = group("Training options");
          for (const c of choices) {
            node(
              panel,
              "strong",
              c.source + " · " + c.name + " (" + c.count + ")",
            );
            node(panel, "p", c.eligible.join(", ") || "No eligible options");
          }
        }
        for (const message of model.rules.warnings) node(body, "p", message);
      }
      const list = group("Granted features");
      void library().then((rows) => {
        for (const r of features(rows, pc)) {
          source(list, prefix + r.id, r.name);
          for (const label of model?.rules.origins.get(r.id) ?? [])
            node(list, "small", "From " + label);
          reference(list, r.name, r.text);
        }
        if (!list.querySelector("details"))
          node(list, "p", "Choose a class and level in the character builder.");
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
  if (editable) allowDrop(d, w, p, draw);
  d.showModal();
}
