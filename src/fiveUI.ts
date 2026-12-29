import { convert, addMember } from "./membership";
import { inform } from "./popup";
import { prefix, composition, roles } from "./packages/components";
import { requestCard } from "./references";
import { localArt, loadLocalArt } from "./localArt";
import { beginPlacement, placeable } from "./placement";
import { registerEntries, collections, type Entry } from "./library";
import { recordType, pkg } from "./packages/revised";
import { isType } from "./packages/policy";
import { startingSaves } from "./packages/pc";
import { setRecords } from "./packages/fiveActions";
import { columns, ruleTables } from "./packages/ruleTables";
import raw from "./packages/revised.txt?raw";
import {
  abilities,
  key,
  materialize,
  modifier,
  type Record5,
} from "./packages/revised";
import { Workspace } from "./storage";
import { type Page, types } from "./packages/registry";
import { readSheet, writeSheet } from "./sections";
import { diceTray } from "./tray";
import "./five.css";

let pending: Promise<Record5[]> | undefined;
export function library(): Promise<Record5[]> {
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
function dice(
  w: Workspace,
  host: HTMLElement,
  expr: string,
  label = expr,
  actor?: Page,
) {
  if (w.preview || document.body.dataset.role === "spectator") return;
  action(host, label, () => diceTray(expr, actor, 0, label));
}
function giveRecord(w: Workspace, pc: Page, r: Record5) {
  if (!w.editable(pc) || !isType(pc.typeId, "five.pc") || !w.enabled(pkg))
    return false;
  if (
    r.kind !== "spell" &&
    (!isType(recordType(r), "core.item") ||
      (!w.referee && !w.personalParent(pc.id)))
  )
    return false;
  if (!pc.database) return false;
  addMember(
    w,
    pc.database,
    prefix + r.id,
    r.kind === "spell" ? { "local.prepared": true } : {},
  );
  w.commit(pc);
  return true;
}
const source = new Workspace();
let root: Page;
const dbs = new Map<string, Page>(),
  pages = new Map<string, Page>();
function libraryPage(r: Record5) {
  let p = pages.get(r.id);
  if (!p) {
    p = materialize(source, r, dbs.get(r.group)!.id);
    pages.set(r.id, p);
  }
  return p;
}
export async function indexLibrary() {
  if (root) return;
  await loadLocalArt();
  const rows = await library();
  setRecords(rows);
  root = source.create("core.page", "5e Revised", null);
  for (const name of new Set(rows.map((r) => r.group)))
    dbs.set(name, source.create("core.database", name, root.id));
  source.preview = true;
  source.commit = () => {};
  const entries = new Map<string, Entry>();
  collections.set(pkg, {
    packageId: pkg,
    title: root.title,
    groups: [...dbs.values()].map((db) => ({
      title: db.title,
      load: () => {
        db.database!.views[0].columns = ["type"];
        for (const r of rows)
          if (r.group === db.title) {
            const page = libraryPage(r);
            entries.set(page.id, refs.get(r.id)!);
          }
        return { source, db, entries };
      },
      count: rows.filter((r) => r.group === db.title).length,
      open: (w, show) => void browse(w, show, { group: db.title }),
    })),
  });
  const refs = new Map<string, Entry>(
    rows.map((r) => [
      r.id,
      {
        source: r.id,
        preview: () => {
          const page = libraryPage(r);
          const actions = r.activities
            ?.map((a) => a.name)
            .filter(Boolean)
            .join(", ");
          const available = new Set(Object.keys(r.fields).map(key));
          available.add(key("description"));
          if (recordType(r) === "five.item" && r.kind !== "item")
            available.add(key("category"));
          return {
            workspace: source,
            page,
            available,
            extra: actions
              ? [{ id: "five.actions", label: "Actions", value: actions }]
              : [],
          };
        },
        copy: (w) => materialize(w, r),
        give:
          r.kind === "spell" || isType(recordType(r), "core.item")
            ? (w, pc) => !!giveRecord(w, pc, r)
            : undefined,
        id: "pkg:" + pkg + ":" + r.id,
        title: r.name,
        typeId: recordType(r),
        group: r.group,
        packageId: pkg,
        open: (w, show) => void browse(w, show, { record: r }),
      },
    ]),
  );
  registerEntries([...refs.values()]);
}
export async function browse(
  w: Workspace,
  show: (p: Page) => void,
  context: {
    group?: string;
    record?: Record5;
    base?: string;
    character?: Page;
  } = {},
) {
  if (!w.enabled(pkg)) return;
  await indexLibrary();
  const d = window5();
  const top = add(d, "header");
  add(top, "strong", root.title);
  const q = add(top, "input");
  q.type = "search";
  q.placeholder = "Search the compendium";
  q.ariaLabel = "Search 5e";
  q.focus();
  const spectator = document.body.dataset.role === "spectator";
  if (w.referee && !context.character)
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
    inform(
      "This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. Formatting and mechanics adapted.",
    ),
  );
  const rows = (await library()).filter(
    (r) => !context.base || isType(recordType(r), context.base),
  );
  let group = context.record?.group ?? context.group ?? "All";
  let selected = context.record;
  if (selected) q.value = selected.name;
  function inspect(r: Record5) {
    for (const b of list.querySelectorAll("button[data-record]"))
      b.setAttribute(
        "aria-current",
        String((b as HTMLElement).dataset.record === r.id),
      );
    const p = libraryPage(r);
    const data = readSheet(source, p);
    detail.replaceChildren();
    add(detail, "small", types.get(p.typeId)!.label);
    const art = localArt(r.id);
    if (art) {
      const img = add(detail, "img");
      img.src = art;
      img.width = 92;
      img.alt = p.title;
    }
    add(detail, "h2", p.title);
    action(detail, "Add to Notecards", () => {
      d.close();
      requestCard("pkg:" + pkg + ":" + r.id);
    });
    if (placeable(w, p.typeId))
      action(detail, "Place on Board", () =>
        beginPlacement("pkg:" + pkg + ":" + r.id),
      ).className = "accent";
    const chips = add(detail, "nav");
    for (const [k, v] of Object.entries(r.fields))
      add(chips, "span", k + " · " + v);
    if (w.referee && !context.character)
      action(detail, "Customize in campaign", () => {
        const copy = materialize(w, r);
        w.commit(copy);
        d.close();
        show(copy);
      }).className = "accent";
    const party = w.list.filter(
      (p) =>
        isType(p.typeId, "five.pc") &&
        w.editable(p) &&
        (r.kind === "spell" || w.referee || w.personalParent(p.id)) &&
        (!context.character || p === context.character),
    );
    if (
      party.length &&
      (isType(recordType(r), "core.item") || r.kind === "spell")
    ) {
      const bar = add(detail, "nav"),
        who = add(bar, "select");
      who.ariaLabel = "Character";
      for (const pc of party) who.add(new Option(pc.title, pc.id));
      action(
        bar,
        r.kind === "spell" ? "Learn spell" : "Add to inventory",
        () => {
          const pc = w.pages.get(who.value)!;
          if (!giveRecord(w, pc, r)) return;
          d.close();
          show(pc);
        },
      );
    }
    if (!spectator && !w.preview)
      for (const expr of new Set(
        String(r.fields.damage ?? "").match(/\d+d\d+(?: *[+-] *\d+)?/g),
      ))
        dice(w, detail, expr);
    add(detail, "p", String(data.properties[key("description")] || ""));
    for (const [name, entries] of Object.entries(ruleTables(r))) {
      if (!entries.length) continue;
      const group = add(detail, "details");
      add(group, "summary", name + " · " + entries.length);
      const wrap = add(group, "div");
      wrap.className = "ruleGrid";
      const grid = add(wrap, "table");
      const keys = columns(entries),
        header = add(grid, "tr");
      for (const k of keys) add(header, "th", k);
      for (const entry of entries) {
        const tr = add(grid, "tr");
        for (const k of keys) {
          const cell = add(tr, "td"),
            value = entry[k];
          const child = ["Feature", "Spell", "Item"].includes(k)
            ? rows.find((x) => x.id === value)
            : undefined;
          if (child) action(cell, child.name, () => inspect(child));
          else cell.textContent = value;
        }
      }
    }
    if (!r.tables?.Progression)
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
    for (const g of [
      "All",
      ...[...dbs.values()]
        .map((p) => p.title)
        .filter((g) => rows.some((r) => r.group === g)),
    ])
      action(nav, g, () => {
        group = g;
        q.value = "";
        selected = undefined;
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
        b.dataset.record = r.id;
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
    if (result.length)
      inspect(selected && result.includes(selected) ? selected : result[0]);
    else add(detail, "p", "No matches. Try another name or category.");
  }
  if (context.record) {
    d.classList.add("libraryCard");
    q.remove();
    nav.remove();
    list.hidden = true;
    inspect(context.record);
    return;
  }
  q.oninput = () => {
    selected = undefined;
    draw();
  };
  draw();
}

export async function builder(w: Workspace, show: (p: Page) => void, p?: Page) {
  if (p ? !w.editable(p) : !w.referee) return;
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
  const parts = prior ? (composition(prior)?.parts ?? []) : [];
  const current = (kind: string) =>
    parts.find((c) => c.type === "five." + kind);
  const first = current("class");
  if (first)
    fields.level.value = String(first.entry.values["local.level"] ?? 1);
  const choice = (kind: string) => {
    const select = field(kind, []) as HTMLSelectElement;
    select.required = !p && kind === "class";
    const old = current(kind);
    select.add(new Option(old ? "Keep " + old.title : "Choose later", ""));
    for (const r of rows
      .filter((r) => r.kind === kind)
      .sort((a, b) => a.name.localeCompare(b.name)))
      select.add(new Option(r.name, prefix + r.id));
    if (old)
      select.value = old.entry.source.startsWith(prefix)
        ? old.entry.source
        : "";
    if (!p && kind === "class") select.selectedIndex = 1;
    return select;
  };
  for (const k of ["class", "race", "background"]) choice(k);
  const sub = choice("subclass");
  const selectedClass = () =>
    rows.find((r) => prefix + r.id === fields.class.value) ?? first?.record;
  function adjust() {
    const milestone = selectedClass()?.tables?.Milestones?.find(
      (r) => r.Rule === "Subclass",
    );
    sub.disabled = Number(fields.level.value) < Number(milestone?.Level ?? 3);
    for (const o of sub.options)
      if (o.value)
        o.hidden =
          rows.find((r) => prefix + r.id === o.value)?.fields.parent !==
          selectedClass()?.fields.identifier;
    if (sub.selectedOptions[0]?.hidden) sub.value = "";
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
  const additions: HTMLSelectElement[] = [];
  for (const [base, label] of [
    ["core.item", "Add equipment"],
    ["five.spell", "Prepare spells"],
    ["five.feat", "Choose feats"],
  ]) {
    const select = add(add(form, "label", label), "select");
    select.multiple = true;
    for (const r of rows
      .filter((r) => isType(recordType(r), base))
      .sort((a, b) => a.name.localeCompare(b.name)))
      select.add(new Option(r.name, prefix + r.id));
    additions.push(select);
  }
  const secondary = add(add(form, "label", "Add another class"), "select");
  secondary.add(new Option("None", ""));
  for (const r of rows.filter((r) => r.kind === "class"))
    secondary.add(new Option(r.name, prefix + r.id));
  const secondaryLevel = add(add(form, "label", "Additional level"), "input");
  secondaryLevel.type = "number";
  secondaryLevel.min = "1";
  secondaryLevel.max = "20";
  secondaryLevel.value = "1";
  secondaryLevel.disabled = true;
  fields.class.addEventListener("change", () =>
    secondary.setCustomValidity(""),
  );
  secondary.onchange = () => {
    secondaryLevel.disabled = !secondary.value;
    secondaryLevel.required = !!secondary.value;
  };
  const more = parts
    .filter((c) => c.type === "five.class" && c !== first)
    .map((c) => {
      const n = add(add(form, "label", c.title + " level"), "input");
      n.type = "number";
      n.min = "1";
      n.max = "20";
      n.required = true;
      n.value = String(c.entry.values["local.level"] ?? 1);
      return { c, n };
    });
  add(
    form,
    "small",
    "Use Classes in Notebook for additional classes. Set multiclass HP, slots, choices and training manually. Existing gear and spells are preserved.",
  );
  action(form, "Cancel", () => d.close());
  add(form, "button", p ? "Save changes" : "Create character").className =
    "accent";
  form.onsubmit = (e) => {
    e.preventDefault();
    if (
      secondary.value &&
      (secondary.value === fields.class.value ||
        parts.some((c) => c.entry.source === secondary.value))
    ) {
      secondary.setCustomValidity(
        "Choose another class or edit its existing level.",
      );
      secondary.reportValidity();
      secondary.oninput = () => secondary.setCustomValidity("");
      return;
    }
    const page =
      p ??
      w.create(
        "five.pc",
        fields.Name.value.trim() || "Adventurer",
        w.list.find(
          (x) =>
            w.editable(x) && isType(x.database?.defaultType ?? "", "core.pc"),
        )?.id ??
          w.scope ??
          null,
      );
    const data = readSheet(w, page);
    data.title = fields.Name.value.trim() || page.title;
    for (const [k, f] of Object.entries(fields))
      if (k !== "Name" && !roles.includes(k) && k !== "level")
        data.properties[key(k)] =
          f.type === "number" ? Number(f.value) : f.value;
    if (!p) {
      const hit = rows.find(
        (r) => r.kind === "class" && prefix + r.id === fields.class.value,
      )!;
      const die = Number(String(hit.fields.hitDie).slice(1)),
        con = modifier(Number(fields.con.value));
      data.properties[key("max")] = data.properties[key("hp")] =
        Math.max(1, die + con) +
        (Number(fields.level.value) - 1) * Math.max(1, die / 2 + 1 + con);
      // Manual training remains distinct from grants supplied by the class.
      if (!hit.tables?.Training)
        data.properties[key("saves")] = startingSaves[hit.name] ?? "";
      data.properties[key("speed")] =
        rows.find((r) => prefix + r.id === fields.race.value)?.name ===
        "Goliath"
          ? 35
          : 30;
    }
    writeSheet(w, page, data);
    const db = page.database!;
    function addSelection(
      source: string,
      values: Record<string, unknown> = {},
    ) {
      return addMember(w, db, source, values);
    }
    for (const kind of roles) {
      const old = current(kind)?.entry;
      const source = fields[kind].value;
      const e = old ?? (source ? addSelection(source) : undefined);
      if (old && source && source !== old.source) {
        delete old.instance;
        old.source = source;
        if (db.defaultKind === "instance") convert(w, old);
      }
      if (e && kind === "class")
        e.values["local.level"] = Number(fields.level.value);
    }
    if (secondary.value)
      addSelection(secondary.value, {
        "local.level": Number(secondaryLevel.value),
      });
    for (const { c, n } of more)
      c.entry.values["local.level"] = Number(n.value);
    for (const select of additions)
      for (const o of select.selectedOptions)
        addSelection(
          o.value,
          select === additions[1] ? { "local.prepared": true } : {},
        );
    w.commit(page);
    d.close();
    show(page);
  };
}

export function checks(w: Workspace, host: HTMLElement, data: Page) {
  const box = add(host, "div");
  box.className = "checks";
  for (const k of abilities) {
    const m = modifier(Number(data.properties[key(k)]));
    dice(w, box, "d20" + signed(m), k.toUpperCase() + " " + signed(m), data);
  }
}
