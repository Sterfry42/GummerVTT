import raw from "./packages/revised.txt?raw";
import {
  abilities,
  features,
  key,
  materialize,
  modifier,
  proficiency,
  type Record5,
} from "./packages/revised";
import { Workspace } from "./storage";
import { type Page, types } from "./packages/registry";
import { readSheet, writeSheet } from "./sections";
import { roll } from "./dice";
import "./five.css";

let pending: Promise<Record5[]> | undefined;
function library(): Promise<Record5[]> {
  return (pending ??= new Response(
    new Blob([Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))])
      .stream()
      .pipeThrough(new DecompressionStream("gzip")),
  ).json());
}
function add<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  text = "",
) {
  const el = document.createElement(tag);
  el.textContent = text;
  host.append(el);
  return el;
}
function action(host: HTMLElement, label: string, run: () => void) {
  const b = add(host, "button", label);
  b.type = "button";
  b.onclick = run;
  return b;
}
function window5() {
  const d = add(document.body, "dialog");
  d.className = "five";
  d.onclose = () => d.remove();
  d.showModal();
  return d;
}
function signed(n: number) {
  return n >= 0 ? "+" + n : String(n);
}
function dice(host: HTMLElement, expr: string, label = expr) {
  const b = action(host, label, () => {
    const r = roll(expr);
    b.textContent = label + " → " + r.total;
    b.title = r.values.join(" + ");
  });
}
export async function browse(w: Workspace, show: (p: Page) => void) {
  const d = window5();
  const top = add(d, "header");
  add(top, "strong", "5e Revised");
  const q = add(top, "input");
  q.type = "search";
  q.placeholder = "Search the compendium";
  q.ariaLabel = "Search 5e";
  q.focus();
  action(top, "New character", () => {
    d.close();
    void builder(w, show);
  });
  action(top, "Close", () => d.close());
  const nav = add(d, "nav"),
    main = add(d, "section"),
    list = add(main, "div"),
    detail = add(main, "div");
  const foot = add(
    d,
    "small",
    "Adapted from Foundry dnd5e 6.1.2 · SRD 5.2 · CC BY 4.0 · ",
  );
  action(foot, "Attribution", () =>
    alert(
      "This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. Formatting and mechanics adapted.",
    ),
  );
  const rows = await library();
  let group = "All";
  const source = new Workspace(),
    dbs = new Map<string, Page>();
  for (const name of new Set(rows.map((r) => r.group)))
    dbs.set(name, source.create("core.database", name, null));
  const pages = new Map<string, Page>();
  function inspect(r: Record5) {
    let p = pages.get(r.id);
    if (!p) {
      p = materialize(source, r, dbs.get(r.group)!.id);
      pages.set(r.id, p);
    }
    const data = readSheet(source, p);
    detail.replaceChildren();
    add(detail, "small", types.get(p.typeId)!.label);
    add(detail, "h2", p.title);
    const chips = add(detail, "nav");
    for (const [k, v] of Object.entries(r.fields))
      add(chips, "span", k + " · " + v);
    action(detail, "Customize in campaign", () => {
      const copy = materialize(w, r);
      w.commit(copy);
      d.close();
      show(copy);
    }).className = "accent";
    const party = w.list.filter((p) => p.typeId === "five.pc");
    if (party.length && (r.group === "Equipment" || r.kind === "spell")) {
      const bar = add(detail, "nav"),
        who = add(bar, "select");
      who.ariaLabel = "Character";
      for (const pc of party) who.add(new Option(pc.title, pc.id));
      action(
        bar,
        r.kind === "spell" ? "Learn spell" : "Add to inventory",
        () => {
          const pc = w.pages.get(who.value)!;
          const sheet = readSheet(w, pc);
          if (r.kind === "spell") {
            const known = new Set(
              String(sheet.properties[key("spells")] ?? "")
                .split(", ")
                .filter(Boolean),
            );
            known.add(r.name);
            sheet.properties[key("spells")] = [...known].join(", ");
          } else {
            const inv = "standard.inventory",
              ids = sheet.properties[inv] as string[];
            if (!Array.isArray(ids)) return;
            const item =
              w.list.find(
                (i) => i.semanticKey === r.id && ids.includes(i.id),
              ) ?? materialize(w, r, pc.id);
            if (ids.includes(item.id)) sheet.quantities![inv][item.id]++;
            else ids.push(item.id);
          }
          writeSheet(w, pc, sheet);
          w.commit(pc);
          d.close();
          show(pc);
        },
      );
    }
    for (const expr of new Set(
      String(r.fields.damage ?? "").match(/\d+d\d+(?: *[+-] *\d+)?/g),
    ))
      dice(detail, expr);
    if (r.kind === "npc" || /extended|External reference|@/.test(r.text))
      add(
        detail,
        "p",
        "Partial conversion · Check action formulas and external references in Foundry.",
      );
    add(detail, "p", String(data.properties[key("description")] || ""));
    for (const [level, id] of r.grants) {
      const child = rows.find((x) => x.id === id);
      if (child)
        action(detail, "Level " + level + " · " + child.name, () =>
          inspect(child),
        );
    }
    detail.scrollTop = 0;
  }
  function draw() {
    nav.replaceChildren();
    list.replaceChildren();
    detail.replaceChildren();
    for (const g of ["All", ...dbs.keys()])
      action(nav, g, () => {
        group = g;
        draw();
      }).setAttribute("aria-pressed", String(group === g));
    const term = q.value.trim().toLowerCase();
    const result = rows
      .filter(
        (r) =>
          (group === "All" || r.group === group) &&
          (r.name + " " + types.get("five." + r.kind)?.label)
            .toLowerCase()
            .includes(term),
      )
      .sort(
        (a, b) =>
          Number(b.name.toLowerCase() === term) -
            Number(a.name.toLowerCase() === term) ||
          a.name.localeCompare(b.name),
      );
    add(list, "small", result.length + " entries");
    let i = 0;
    function more() {
      for (const r of result.slice(i, i + 80)) {
        const b = action(list, r.name, () => inspect(r));
        add(b, "small", types.get("five." + r.kind)!.label.slice(5));
      }
      i += 80;
      if (i < result.length) {
        const b = action(list, "Show more", () => {
          b.remove();
          more();
        });
      }
    }
    more();
    list.scrollTop = 0;
    if (result.length) inspect(result[0]);
    else add(detail, "p", "No matches. Try another name or category.");
  }
  q.oninput = draw;
  draw();
}

export async function builder(w: Workspace, show: (p: Page) => void, p?: Page) {
  const rows = await library(),
    d = window5();
  d.classList.add("creator");
  add(d, "h2", p ? "Advance character" : "Create a character");
  const prior = p ? readSheet(w, p) : undefined;
  const fields: Record<string, HTMLInputElement | HTMLSelectElement> = {};
  const form = add(d, "form");
  function field(
    k: string,
    choices?: string[],
    initial = "",
    min = 1,
    max = 20,
  ) {
    const l = add(form, "label", k === "race" ? "Species" : k);
    const f = choices ? add(l, "select") : add(l, "input");
    if (f instanceof HTMLSelectElement)
      for (const c of choices ?? []) f.add(new Option(c, c));
    else if (k !== "Name") {
      f.type = "number";
      f.min = String(min);
      f.max = String(max);
    }
    f.value = String(
      k === "Name" ? (p?.title ?? "") : (prior?.properties[key(k)] ?? initial),
    );
    f.required = true;
    fields[k] = f;
    return f;
  }
  field("Name");
  field("level", undefined, "1");
  const options = (k: string) =>
    rows
      .filter((r) => r.kind === k)
      .map((r) => r.name)
      .sort();
  for (const k of ["class", "race", "background"])
    field(k, options(k), options(k)[0]);
  const sub = field("subclass", []) as HTMLSelectElement;
  function adjust() {
    const old = sub.value || String(prior?.properties[key("subclass")] ?? "");
    sub.replaceChildren(new Option("Choose later", ""));
    sub.disabled = Number(fields.level.value) < 3;
    if (!sub.disabled)
      for (const r of rows)
        if (
          r.kind === "subclass" &&
          r.fields.parent === fields.class.value.toLowerCase()
        )
          sub.add(new Option(r.name, r.name, false, r.name === old));
  }
  fields.class.onchange = fields.level.oninput = adjust;
  adjust();
  abilities.forEach((k, i) =>
    field(k, undefined, String([15, 14, 13, 12, 10, 8][i]), 1, 30),
  );
  add(
    form,
    "small",
    "Enter final scores. Starting HP uses hit die + CON. Adjust later HP, equipment and spell slots manually.",
  );
  action(form, "Cancel", () => d.close());
  add(form, "button", p ? "Save changes" : "Create character").className =
    "accent";
  form.onsubmit = (e) => {
    e.preventDefault();
    const page =
      p ??
      w.create(
        "five.pc",
        fields.Name.value.trim() || "Adventurer",
        w.list.find((x) => x.database?.defaultType === "core.pc")?.id ??
          w.scope ??
          null,
      );
    const data = readSheet(w, page);
    data.title = fields.Name.value.trim() || page.title;
    for (const [k, f] of Object.entries(fields))
      if (k !== "Name")
        data.properties[key(k)] =
          f.type === "number" ? Number(f.value) : f.value;
    if (!p) {
      const hit = rows.find(
        (r) => r.kind === "class" && r.name === fields.class.value,
      )!;
      const die = Number(String(hit.fields.hitDie).slice(1)),
        con = modifier(Number(fields.con.value));
      data.properties[key("max")] = data.properties[key("hp")] =
        Math.max(1, die + con) +
        (Number(fields.level.value) - 1) * Math.max(1, die / 2 + 1 + con);
      data.properties[key("ac")] = 10 + modifier(Number(fields.dex.value));
    }
    writeSheet(w, page, data);
    w.commit(page);
    d.close();
    show(page);
  };
}

export async function checks(host: HTMLElement, data: Page, edit?: () => void) {
  const box = add(host, "div");
  box.className = "checks";
  const value = (k: string) => data.properties[key(k)];
  const pb = proficiency(Number(value("level") ?? 1));
  if (edit) {
    action(box, "Advance", edit);
    add(box, "small", "Proficiency +" + pb);
  }
  const has = (field: string, k: string) =>
    String(value(field))
      .toLowerCase()
      .split(/[,;]\s*/)
      .includes(k);
  for (const k of abilities) {
    const m = modifier(Number(value(k)));
    dice(box, "d20" + signed(m), k.toUpperCase() + " " + signed(m));
    if (edit) {
      const save = m + (has("saves", k) ? pb : 0);
      dice(box, "d20" + signed(save), "Save " + signed(save));
    }
  }
  if (!edit) return;
  const skill = add(box, "details");
  add(skill, "summary", "Skills & proficiency");
  add(
    skill,
    "p",
    "List trained skills and save abbreviations (str, dex…) in the fields below, separated by commas.",
  );
  for (const [k, names] of Object.entries({
    str: "athletics",
    dex: "acrobatics,sleight of hand,stealth",
    int: "arcana,history,investigation,nature,religion",
    wis: "animal handling,insight,medicine,perception,survival",
    cha: "deception,intimidation,performance,persuasion",
  })) {
    for (const n of names.split(",")) {
      const bonus = modifier(Number(value(k))) + (has("skills", n) ? pb : 0);
      dice(skill, "d20" + signed(bonus), n + " " + signed(bonus));
    }
  }
  const rows = await library();
  for (const spell of String(value("spells") ?? "").split(", ")) {
    const record = rows.find((r) => r.kind === "spell" && r.name === spell);
    if (record) {
      const entry = add(box, "details");
      add(entry, "summary", record.name);
      add(entry, "p", record.text);
    }
  }
  for (const r of features(rows, data)) {
    const item = add(box, "details");
    add(item, "summary", r.name);
    add(item, "p", r.text);
  }
}
