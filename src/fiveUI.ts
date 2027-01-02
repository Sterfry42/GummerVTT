import { abilityPanel } from "./abilityUI";
import { searchIndex } from "./searchTerms.ts";
import { addMember } from "./membership";
import { inform } from "./popup";
import { prefix } from "./packages/components";
import { requestCard } from "./references";
import { localArt, loadLocalArt } from "./localArt";
import { beginPlacement, placeable } from "./placement";
import { category, selectable } from "./packages/choices";
import { ruleText } from "./choiceUI";
import { registerEntries, collections, type Entry } from "./library";
import { recordType, pkg } from "./packages/revised";
import { isType } from "./packages/policy";
import { guided } from "./guided";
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
import { readSheet } from "./sections";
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
  if (
    !selectable(r) ||
    !w.editable(pc) ||
    !isType(pc.typeId, "five.pc") ||
    !w.enabled(pkg)
  )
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
        category: category(r),
        selectable: selectable(r),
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
        copy: r.kind === "rule" ? undefined : (w) => materialize(w, r),
        give:
          r.kind === "spell" ||
          (selectable(r) && isType(recordType(r), "core.item"))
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
    if (r.kind !== "rule" && w.referee && !context.character)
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
      selectable(r) &&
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
    ruleText(detail, r, rows, inspect);
    abilityPanel(detail, source, p, true);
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
    const find = searchIndex(term, w);
    const result = rows
      .filter(
        (r) =>
          (group === "All" || r.group === group) &&
          find(r.name + " " + types.get("five." + r.kind)?.label) >= 0,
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

export async function builder(
  w: Workspace,
  show: (p: Page) => void,
  p?: Page,
  onboard?: { key: string; name: string },
  initialName = "",
) {
  if (p ? !w.editable(p) : !w.referee) return;
  const rows = await library();
  if (w.enabled(pkg)) guided(w, rows, show, p, onboard, initialName);
}

export function checks(w: Workspace, host: HTMLElement, data: Page) {
  const box = add(host, "div");
  box.className = "checks";
  for (const k of abilities) {
    const m = modifier(Number(data.properties[key(k)]));
    dice(w, box, "d20" + signed(m), k.toUpperCase() + " " + signed(m), data);
  }
}
