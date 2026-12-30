import { searchIndex } from "./searchTerms.ts";
import { propertyField, searchField } from "./controls";
import { popup } from "./popup";
import { allowDrop } from "./entryUI";
import { beginPlacement, placeable } from "./placement";
import { hasActions, sheetActions } from "./actionUI";
import { face } from "./identity";
import { requestCard, referenceDrag, pageSource, pageDrag } from "./references";
import {
  contextMenu,
  copyText,
  reference,
  resolve,
  pickAction,
} from "./commands";
import { boardPanels } from "./panels";
import { lookup, entry } from "./library";
import { isType } from "./packages/policy";
import "./character";
import { checks } from "./fiveUI";
import { creationTypes } from "./catalog";
import {
  readSheet,
  writeSheet,
  portrait as portraitArt,
  setImage,
  section as findSection,
  words,
} from "./sections";
import { type Page, definition } from "./packages/registry";
import { assetId, type Workspace } from "./storage";
import type { Board, Point, Token } from "./model";
import { url, type Table } from "./view";
import { notify, modal, dialog, formats, pick, readImage } from "./tabletop";
import {
  bind,
  campaign,
  place,
  sheetData,
  sheetInstance,
  sheetFor,
  adjustItem,
  promote,
  saveInstance,
} from "./entities";
import "./entities.css";

function el<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  k: K,
  text = "",
  cls = "",
) {
  const n = document.createElement(k);
  n.className = cls;
  n.textContent = text;
  host.append(n);
  return n;
}
function btn(host: HTMLElement, title: string, fn: () => void, cls = "") {
  const b = el(host, "button", title, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function photo(host: HTMLElement, art: string | undefined, title: string) {
  const a = el(host, "span", title[0], "face");
  if (art) {
    a.textContent = "";
    el(a, "img").src = url(art);
  }
}
function ask(
  label: string,
  initial: string,
  done: (name: string) => void,
  kind?: HTMLSelectElement,
) {
  modal(
    label,
    '<input required maxlength="60" aria-label="Name" placeholder="Name"><button class="accent">Create</button>',
    () => {
      const value = name.value.trim();
      if (value) {
        dialog.close();
        done(value);
      }
    },
  );
  const name = dialog.querySelector("input")!;
  name.value = initial;
  if (kind) name.before(kind);
  name.select();
}
export const entityDrag = pageDrag;
const recent: string[] = [];
let rememberedFilter = "";
export function entities(
  shell: HTMLElement,
  w: Workspace,
  scene: Page,
  board: Board,
  table: Table,
  commit: () => void,
  render: () => void,
  open: (p: Page, v?: "document" | "board") => void,
) {
  const area = shell.querySelector<HTMLElement>(".playfield")!;
  const roster = shell.querySelector("aside")!;
  roster.querySelector<HTMLElement>(".heading")!.hidden = true;
  const inspector = document.createElement("div");
  inspector.className = "inspector";
  const browser = document.createElement("div");
  browser.className = "browse";
  let group: { packageId: string; group: string } | undefined;
  const clear = btn(browser, "", () => {
    group = undefined;
    clear.hidden = true;
    list();
  });
  clear.hidden = true;
  const tools = el(browser, "div", "", "entityLine");
  const filter = el(tools, "select");
  filter.ariaLabel = "Entity type";
  filter.add(new Option("All entities", ""));
  filter.add(new Option("Recently used", "recent"));
  const options = creationTypes(w).filter(([id]) => sheetFor(w, id));
  const filters = new Set([
    ...options.map(([id]) => id),
    ...w.list.filter((p) => sheetFor(w, p.typeId)).map((p) => p.typeId),
  ]);
  for (const id of filters) filter.add(new Option(sheetFor(w, id)!.group, id));
  if (Array.from(filter.options).some((o) => o.value === rememberedFilter))
    filter.value = rememberedFilter;
  const root = campaign(w, scene);
  const pages = () =>
    w.list.filter(
      (p) =>
        sheetFor(w, p.typeId) && (campaign(w, p) === root || !campaign(w, p)),
    );
  const records = el(browser, "div", "", "entityList");
  const search = searchField(browser, "Find an entity…", () => list());
  records.before(search);
  const windows = new Map<
    string,
    {
      node: HTMLElement;
      draw: () => void;
      token?: Token;
      page: Page;
      setOrigin: (token?: Token) => void;
    }
  >();
  const panels = boardPanels(shell, w, [
    {
      id: "entities",
      title: "Entity Browser",
      scope: "campaign",
      content: browser,
      onOpen: () => {
        list();
        search.focus();
      },
    },
    { id: "scene", title: "Scene Contents", scope: "view", content: roster },
    {
      id: "inspector",
      title: "Inspector",
      scope: "context",
      content: inspector,
    },
  ]);
  const show = panels.controls.get("entities")!;
  const labels = btn(panels.menu, "Always show labels", () => {
    table.alwaysLabels = !table.alwaysLabels;
    localStorage.setItem(
      "gummer.labels",
      table.alwaysLabels ? "always" : "hover",
    );
    labels.setAttribute("aria-pressed", String(table.alwaysLabels));
    table.invalidate();
  });
  labels.setAttribute("aria-pressed", String(table.alwaysLabels));
  shell.addEventListener("library-group", (e) => {
    group = (e as CustomEvent).detail;
    clear.hidden = false;
    clear.textContent = group!.group + " ×";
    search.value = filter.value = "";
    show(true);
  });
  function selection(t?: Token, resource?: HTMLElement) {
    const scroll = inspector.scrollTop;
    inspector.replaceChildren();
    if (!t || table.selection.size > 1) {
      el(
        inspector,
        "p",
        t
          ? table.selection.size + " tokens selected"
          : "Select a token to inspect it.",
      );
      return;
    }
    const linked = w.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    const header = el(inspector, "div", "", "entityLine");
    header.append(
      face(w, {
        token: t,
        title: "Locate " + t.name,
        action: () => table.focusTokens([t]),
      }),
    );
    el(header, "strong", t.name);
    if (linked) {
      const row = el(inspector, "div", "", "tokenRelation");
      el(row, "small", t.instance ? "ⓘ Instance" : "Linked to");
      btn(row, linked.title, () => open(linked, "document")).title =
        "Open in Notebook";
    } else if (w.referee) btn(inspector, "Link character", () => assign(t));
    if (resource) inspector.append(resource);
    const valid = () => board.find(t.id) === t && shell.isConnected;
    const edit = w.referee && !w.preview;
    const move = table.canMove(t);
    function number(
      label: string,
      value: number,
      change: (v: number) => void,
      allowed: boolean,
    ) {
      const field = propertyField(
        inspector,
        label,
        value,
        (v) => {
          if (!allowed || !valid()) return;
          change(Number(v));
          commit();
        },
        "number",
      );
      field.disabled = !allowed;
      field.step = "any";
      field.min = "-10000000";
      field.max = "10000000";
      field.required = true;
      return field;
    }
    number("X (px)", t.x, (v) => (t.x = v), move);
    number("Y (px)", t.y, (v) => (t.y = v), move);
    const size = number(
      "Size (squares)",
      t.size,
      (v) => {
        t.size = v;
        board.place(t, t);
      },
      edit,
    );
    size.min = "1";
    size.max = "6";
    size.step = "1";
    const side = el(
      el(inspector, "label", "Allegiance", "propertyField"),
      "select",
    );
    for (const [value, title] of [
      ["", "Automatic"],
      ["party", "Party"],
      ["hostile", "Hostile"],
      ["neutral", "Neutral"],
    ])
      side.add(new Option(title, value));
    side.value = String(t.properties?.side ?? "");
    side.disabled = !edit;
    side.onchange = () => {
      if (!edit || !valid()) return;
      if (side.value) (t.properties ??= {}).side = side.value;
      else if (t.properties) delete t.properties.side;
      commit();
    };
    const status = propertyField(
      inspector,
      "Status",
      String(t.properties?.status ?? ""),
      (v) => {
        if (!edit || !valid()) return;
        (t.properties ??= {}).status = v;
        commit();
      },
    );
    status.maxLength = 100;
    status.disabled = !edit;
    const toggle = (
      label: string,
      key: "flipped" | "hidden",
      allowed: boolean,
    ) => {
      const input = el(el(inspector, "label", label, "propertyField"), "input");
      input.type = "checkbox";
      input.checked = !!t[key];
      input.disabled = !allowed;
      input.onchange = () => {
        if (!allowed || !valid()) return;
        t[key] = input.checked;
        commit();
      };
    };
    toggle("Flipped", "flipped", move);
    if (edit) toggle("Hidden from players", "hidden", true);
    if (edit && w.remote)
      btn(inspector, "Assign control", () =>
        w.remote?.control(board.data.id, t.id),
      );
    inspector.scrollTop = scroll;
  }
  function touch(p: Page) {
    const i = recent.indexOf(p.id);
    if (i >= 0) recent.splice(i, 1);
    recent.unshift(p.id);
    recent.length = Math.min(12, recent.length);
  }
  function changed(p: Page) {
    w.commit(p);
    window.dispatchEvent(new Event("page-tree"));
    list();
    render();
  }
  function create() {
    const type = document.createElement("select");
    type.ariaLabel = "Entity type";
    for (const [id, t] of options) type.add(new Option(t.label, id));
    if (options.some(([id]) => id === filter.value)) type.value = filter.value;
    ask(
      "New entity",
      "",
      (name) => {
        const p = w.create(type.value, name, root);
        filter.value = p.typeId;
        search.value = "";
        changed(p);
        inspect(p);
      },
      type,
    );
  }
  if (options.length) btn(tools, "+ New", create, "accent");
  filter.onchange = () => list();
  list();
  function add(
    p: Page,
    point: Point = table.center,
    n = 1,
    kind?: "link" | "instance",
  ) {
    if (!sheetFor(w, p.typeId)?.placeable) return;
    const step = board.data.grid.step * (p.tokenStyle?.size ?? 1);
    const cols = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++)
      table.selected = place(
        w,
        board,
        p,
        {
          x: point.x + step * ((i % cols) - Math.floor(cols / 2)),
          y:
            point.y +
            step * (Math.floor(i / cols) - Math.floor((n - 1) / cols / 2)),
        },
        kind,
      ).id;
    touch(p);
    commit();
    list();
    if (area.clientWidth < 680) show(false);
  }
  function list() {
    rememberedFilter = filter.value;
    records.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const match = searchIndex(query, w);
    const found = group
      ? []
      : pages().filter(
          (p) =>
            (!filter.value ||
              (filter.value === "recent"
                ? recent.includes(p.id)
                : isType(p.typeId, filter.value))) &&
            match(p.title) >= 0,
        );
    found.sort((a, b) =>
      filter.value === "recent"
        ? recent.indexOf(a.id) - recent.indexOf(b.id)
        : a.title.localeCompare(b.title),
    );
    const hits =
      filter.value === "recent"
        ? []
        : lookup(w, query, filter.value, group ? Infinity : 20, group);
    if (hits.length) {
      el(records, "small", "Package results");
      for (const ref of hits) {
        const b = btn(records, ref.title + " · " + ref.group, () =>
          ref.open(w, inspect),
        );
        const placeable =
          w.referee && ref.copy && sheetFor(w, ref.typeId)?.placeable;
        if (placeable)
          b.oncontextmenu = (e) =>
            contextMenu(e, [
              { label: "Place on Board", run: () => beginPlacement(ref.id) },
            ]);
        referenceDrag(b, ref.id);
        b.title = placeable
          ? "Drag to place a campaign copy"
          : ref.give
            ? "Drag onto a compatible character sheet or Notecards"
            : "Drag to Notecards";
      }
      if (found.length) el(records, "small", "Campaign");
    }
    if (!found.length && !hits.length)
      el(
        records,
        "p",
        options.length
          ? "No matches. Try another filter or create an entity."
          : "No matching entities. Try a different filter.",
      );
    for (const p of found) {
      const spec = sheetFor(w, p.typeId)!;
      const row = el(records, "div", "", "entityLine entry");
      const b = btn(row, "", () => inspect(p));
      b.append(face(w, { page: p }));
      const view = readSheet(w, p);
      const meta = el(b, "span");
      el(meta, "b", p.title);
      el(
        meta,
        "small",
        definition(p).label +
          (spec.health
            ? " · " +
              (view.properties[spec.health[0]] ?? "–") +
              "/" +
              (view.properties[spec.health[1]] ?? "–")
            : ""),
      );
      pageSource(b, w, p);
      if (w.referee && spec.placeable)
        btn(row, "+", () => add(p)).title = "Place at map center";
      const menu = (e: MouseEvent) =>
        contextMenu(
          e,
          resolve(w, { kind: "entity", page: p }, [
            { id: "entity.open", label: "Open sheet", run: () => inspect(p) },
            {
              id: "entity.notebook",
              label: "Open in Notebook",
              run: () => open(p, "document"),
            },
            {
              id: "entity.copy",
              label: "Copy reference",
              run: () => copyText(reference(p)),
            },
            {
              id: "entity.place",
              label: "Place on board",
              visible: () => placeable(w, p.typeId),
              run: () => beginPlacement(p.id),
            },
            {
              id: "entity.placeMany",
              label: "Place multiple at center…",
              visible: () => placeable(w, p.typeId),
              run: async () => {
                const quantity = document.createElement("input");
                quantity.type = "number";
                quantity.ariaLabel = "Quantity";
                quantity.required = true;
                quantity.value = quantity.min = "1";
                quantity.max = "30";
                if (
                  (await popup({
                    title: "Place " + p.title + " at center",
                    content: quantity,
                    focus: quantity,
                    submit: "Place",
                  })) &&
                  area.isConnected &&
                  w.pages.get(p.id) === p &&
                  placeable(w, p.typeId)
                )
                  add(p, table.center, quantity.valueAsNumber);
              },
            },
            {
              id: "entity.duplicate",
              label: "Duplicate",
              visible: () => w.referee,
              run: () => {
                const copy = w.duplicate(p);
                changed(copy);
                inspect(copy);
              },
            },
          ]),
        );
      row.oncontextmenu = menu;
      const more = btn(row, "⋯", () => {});
      more.onclick = menu;
      more.ariaLabel = "Actions for " + p.title;
    }
  }
  function close(key: string) {
    panels.remove("sheet:" + key);
    windows.delete(key);
  }
  function sync(remote = false) {
    for (const [key, win] of windows) {
      if (win.token) {
        const current = sheetInstance(board, win.page, win.token);
        if (!current) {
          close(key);
          continue;
        }
        if (current !== win.token) {
          win.token = current;
          win.setOrigin(current);
          win.draw();
        }
      } else if (remote) win.draw();
      panels.rename(
        "sheet:" + key,
        win.token ? "Encounter · " + win.token.name : win.page.title,
      );
    }
  }
  function convert(t: Token) {
    const existing = w.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    const select = document.createElement("select");
    select.ariaLabel = "Character type";
    select.add(new Option("NPC", "core.npc"));
    for (const [id, t] of options)
      if (isType(id, "core.pc")) select.add(new Option(t.label, id));
    ask(
      t.instance
        ? "Create a page and relink this instance"
        : existing
          ? "Make linked note a character"
          : "Create character",
      (!t.instance && existing?.title) || t.name,
      (name) => {
        if (existing && !t.instance && existing.typeId === "core.page") {
          existing.title = name;

          w.applyType(existing, select.value);
          if (!portraitArt(w, existing))
            setImage(w, existing, "Portrait", t.art);
          t.name = name;
          commit();
          changed(existing);
          inspect(existing);
          return;
        }
        const p = promote(w, scene, t, name, select.value);
        commit();
        changed(p);
        inspect(p);
      },
      t.instance ? undefined : select,
    );
  }
  function quick(t: Token, by: number, absolute = false) {
    const p = w.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    if (
      !p ||
      !w.editable(p) ||
      (t.instance && !w.referee) ||
      !Number.isFinite(by)
    )
      return;
    const pair = sheetFor(w, p.typeId)?.health;
    if (!pair) return;
    const data = sheetData(w, p, t);
    const [key, max] = pair;
    const adjust = sheetFor(w, p.typeId)?.adjustHealth;
    if (adjust && !absolute) adjust(data, by);
    else
      data.properties[key] = Math.max(
        0,
        Math.min(
          Number(data.properties[max] ?? Infinity),
          absolute ? by : Number(data.properties[key] ?? 0) + by,
        ),
      );
    if (t.instance) commit();
    else {
      writeSheet(w, p, data);
      changed(p);
    }
    windows.get(t.instance?.id ?? p.id)?.draw();
  }
  function inspect(p: Page, t?: Token, restoring = false) {
    if (w.pages.get(p.id) !== p || p.boardOnly) return;
    const spec = sheetFor(w, p.typeId);
    if (!spec) return;
    let origin = t;
    touch(p);
    if (spec.open && w.enabled(definition(p).packageId ?? "")) {
      if (!restoring)
        spec.open(
          w,
          p,
          () => {
            if (area.isConnected) {
              list();
              render();
            }
          },
          origin,
        );
      return;
    }
    if (!t?.instance) t = undefined;
    const key = t?.instance?.id ?? p.id;
    if (!restoring && area.clientWidth < 680) show(false);
    const previous = windows.get(key);
    if (previous) {
      panels.controls.get("sheet:" + key)?.(true);
      previous.setOrigin(origin);
      previous.node.focus();
      return;
    }
    const win = document.createElement("div");
    win.className = "sheet";
    win.tabIndex = -1;
    const offset = (windows.size % 5) * 24;
    const reveal = panels.add({
      id: "sheet:" + key,
      title: t ? "Encounter · " + t.name : p.title,
      scope: "document",
      content: win,
      defaults: {
        dock: "float",
        x: 80 + offset,
        y: 52 + offset,
        width: 384,
        height: 520,
      },
      onClose: () => close(key),
    });
    if (!restoring) reveal(true);
    if (!p.boardOnly) {
      const handle = btn(
        win,
        "Add to Notecards",
        () => requestCard(t?.instance?.id ?? p.id),
        "cardHandle",
      );
      if (!t?.instance) referenceDrag(handle, p.id);
    }
    const draw = standardSheet(win, w, p, open, changed, inspect, {
      instance: () => t,
      origin: () => origin,
      board,
      commit,
      convert,
      render,
    });
    windows.set(key, {
      node: win,
      draw,
      token: t,
      page: p,
      setOrigin: (token) => {
        origin = token;
        if (t?.instance) t = token;
      },
    });
    draw();
    if (!restoring) win.focus({ preventScroll: true });
  }
  function assign(t: Token) {
    const choices = pages()
      .filter((p) => placeable(w, p.typeId))
      .map((p) => ({
        id: "token.link." + p.id,
        icon: () => face(w, { page: p }),
        page: p,
        label: p.title,
        contextLabel: definition(p).label,
        run: () => {
          if (
            !placeable(w, p.typeId) ||
            board.find(t.id) !== t ||
            !area.isConnected ||
            w.pages.get(p.id) !== p
          )
            return;
          bind(w, t, p);
          t.name = p.title;
          commit();
        },
      }));
    if (!choices.length)
      return notify("Create a character in the Entity Browser first");
    if (choices.length === 1) choices[0].run();
    else void pickAction("Link " + t.name + " to…", choices);
  }
  for (const p of pages()) {
    const state = w.layout.panels?.[(w.scope ?? "local") + ":sheet:" + p.id];
    if (state?.pinned && w.editable(p)) inspect(p, undefined, true);
  }
  for (const t of board.data.tokens) {
    if (!t.instance || !w.referee) continue;
    const state =
      w.layout.panels?.[(w.scope ?? "local") + ":sheet:" + t.instance.id];
    const p = w.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    if (p && state?.pinned) inspect(p, t, true);
  }
  return {
    panels,
    selection,
    inspect,
    quick,
    convert,
    add,
    sync,
    assign,
    show,
  };
}

// Both mounted and off-board sheets edit the same document-backed fields.
// Only the board can supply an instance, commit a token or promote it.
function standardSheet(
  win: HTMLElement,
  w: Workspace,
  p: Page,
  open: (page: Page, view?: "document" | "board") => void,
  changed: (page: Page) => void,
  inspect: (page: Page) => void,
  scene?: {
    instance: () => Token | undefined;
    origin: () => Token | undefined;
    board: Board;
    commit: () => void;
    convert: (t: Token) => void;
    render: () => void;
  },
) {
  const body = el(win, "div", "", "sheetBody");
  function draw() {
    const t = scene?.instance();
    const origin = scene?.origin();
    const spec = sheetFor(w, p.typeId)!;
    const data = sheetData(w, p, t);
    const scroll = body.scrollTop;
    body.replaceChildren();
    const editable = () =>
      (t ? !!w.pages.get(p.id) : w.pages.get(p.id) === p) &&
      (t ? w.referee : w.editable(p)) &&
      (!t || (w.referee && scene?.board.find(t.id) === t));
    if (!editable()) {
      const identity = el(body, "div", "", "entityLine");
      identity.append(face(w, { page: p, token: t }));
      el(identity, "strong", data.title);
      el(body, "small", "View only");
      for (const field of spec.fields) {
        const value = data.properties[field.id];
        if (value == null || value === "") continue;
        const row = el(body, "div", "", "sheetFact");
        el(row, "b", field.name);
        el(
          row,
          "span",
          Array.isArray(value)
            ? value
                .map((v) =>
                  field.kind === "relation"
                    ? (w.pages.get(v)?.title ?? "Unavailable")
                    : String(v),
                )
                .join(", ")
            : String(value),
        );
      }
      btn(body, "Open in Notebook", () => open(p, "document"));
      body.scrollTop = scroll;
      return;
    }
    function save() {
      if (!editable()) return;
      if (t) {
        saveInstance(t, data);
        scene!.commit();
      } else {
        writeSheet(w, p, data);
        changed(p);
      }
    }
    if (spec.render) {
      spec.render(body, data, save);
      return;
    }
    const hero = el(body, "div", "", "entityLine hero");
    const portrait = btn(hero, "", () =>
      pick(formats, async (f) => {
        const art = assetId(await readImage(f));
        if (!win.isConnected || !editable()) return;
        if (spec.document) setImage(w, p, "Portrait", art);
        else p.cover = art;
        save();
        draw();
      }),
    );
    portrait.title = "Change portrait";
    portrait.append(face(w, { page: p, token: t }));
    portrait.disabled = !!t;
    if (!w.owner(p.id) && placeable(w, p.typeId))
      btn(body, "Place on board", () => beginPlacement(p.id));
    if (hasActions(w, p, origin))
      btn(body, "Actions", () => sheetActions(w, p, origin));
    const name = el(hero, "input");
    name.value = data.title;
    name.maxLength = 60;
    name.ariaLabel = "Name";
    name.onchange = () => {
      data.title = name.value = name.value.trim() || data.title;
      save();
    };
    if (
      spec.health &&
      spec.health.every((k) => Object.hasOwn(data.properties, k))
    ) {
      const [hp, max] = spec.health;
      const row = el(body, "div", "", "entityLine vitals");
      const bar = el(body, "progress");
      bar.ariaLabel = "Health";
      const update = () => {
        bar.hidden =
          !Number.isFinite(data.properties[hp]) ||
          !Number.isFinite(data.properties[max]);
        bar.max = Math.max(1, Number(data.properties[max] ?? 1));
        bar.value = Number(data.properties[hp] ?? 0);
      };
      function number(key: string, title: string) {
        const input = el(row, "input");
        input.type = "number";
        input.min = "0";
        input.ariaLabel = title;
        input.value = String(data.properties[key] ?? "");
        input.onchange = () => {
          if (input.value && input.checkValidity()) {
            data.properties[key] = input.valueAsNumber;
            update();
            save();
          } else input.value = String(data.properties[key] ?? "");
        };
        return input;
      }
      function adjust(by: number) {
        if (!Number.isFinite(data.properties[hp])) return;
        if (spec.adjustHealth) spec.adjustHealth(data, by);
        else
          data.properties[hp] = Math.max(
            0,
            Math.min(
              Number(data.properties[max] ?? Infinity),
              Number(data.properties[hp] ?? 0) + by,
            ),
          );
        save();
        draw();
      }
      el(row, "b", "HP");
      btn(row, "−", () => adjust(-1));
      number(hp, "Health");
      el(row, "span", "/");
      number(max, "Max health");
      btn(row, "+", () => adjust(1));
      update();
    }
    if (w.enabled("five.revised") && p.typeId === "five.npc")
      void checks(w, body, data);
    for (const f of spec.fields) {
      if (spec.health?.includes(f.id) || spec.inventory === f.id) continue;
      if (spec.document && !Object.hasOwn(data.properties, f.id)) continue;
      const label = el(
        body,
        "label",
        spec.document ? f.name : (w.field(f.id)?.name ?? f.name),
      );
      const prior = data.properties[f.id];
      if (f.kind === "select" || f.kind === "relation" || f.kind === "tags") {
        const input = el(label, "select");
        input.multiple = f.kind !== "select";
        if (!input.multiple) input.add(new Option("—", ""));
        const choices =
          f.kind === "relation"
            ? w.list.filter((q) => q !== p).map((q) => [q.id, q.title])
            : f.options.map((v) => [v, v]);
        for (const [id, title] of choices)
          input.add(
            new Option(
              title,
              id,
              false,
              Array.isArray(prior) ? prior.includes(id) : prior === id,
            ),
          );
        input.onchange = () => {
          data.properties[f.id] = input.multiple
            ? Array.from(input.selectedOptions, (o) => o.value)
            : input.value;
          save();
        };
      } else {
        if (f.id === "standard.description") {
          const note = el(label, "textarea");
          note.rows = 3;
          note.value = String(prior ?? "");
          note.onchange = () => {
            data.properties[f.id] = note.value;
            save();
          };
          continue;
        }
        const input = el(label, "input");
        input.type = f.kind === "check" ? "checkbox" : f.kind;
        input.checked = !!prior;
        input.value = String(prior ?? "");
        input.onchange = () => {
          data.properties[f.id] =
            f.kind === "number"
              ? input.value
                ? input.valueAsNumber
                : null
              : f.kind === "check"
                ? input.checked
                : input.value;
          save();
          if (p.typeId === "five.pc" || p.typeId === "five.npc") draw();
        };
      }
    }
    const isItem = (id?: string) => isType(id ?? "", "core.item");
    if (!t && p.database?.explicitOnly && w.editable(p))
      allowDrop(win, w, p, draw);
    const inv = spec.inventory;
    if (!spec.document) {
      for (const node of w.docs.get(p.id)?.content ?? []) {
        const text = words(node).trim();
        if (text) el(body, node.type === "heading" ? "h4" : "p", text);
      }
    }
    const story = spec.document && findSection(w.docs.get(p.id)!, "Backstory");
    if (story && story.body.some((n) => words(n))) {
      const bio = el(body, "details");
      el(bio, "summary", "Backstory");
      for (const n of story.body)
        if (words(n)) el(bio, n.type === "heading" ? "h4" : "p", words(n));
    }
    if (inv && (!spec.document || Array.isArray(data.properties[inv]))) {
      const section = el(body, "div", "", "pack");
      el(section, "b", "Inventory");
      btn(section, "Add item", () => {
        const choices = w.list
          .filter((q) => isItem(q.typeId))
          .map((q) => ({
            page: q,
            icon: () => face(w, { page: q }),
            label: q.title,
            run: () => {
              if (editable() && win.isConnected) change(q.id, 1);
            },
          }));
        if (!choices.length) return notify("Create an item first.");
        if (choices.length === 1) choices[0].run();
        else void pickAction("Add item", choices);
      });
      function change(id: string, n: number) {
        if (!isItem(w.pages.get(id)?.typeId) && n > 0) return;
        adjustItem(data, inv!, id, n);
        save();
        draw();
      }

      win.ondragover = (e) => {
        e.preventDefault();
        win.classList.add("receiving");
      };
      win.ondragleave = () => win.classList.remove("receiving");
      win.ondrop = (e) => {
        e.preventDefault();
        win.classList.remove("receiving");
        const id = e.dataTransfer!.getData(entityDrag);
        const ref = entry(w, id);
        if (ref) {
          if (!t && ref.give?.(w, p)) {
            draw();
            scene?.render();
            window.dispatchEvent(new Event("page-tree"));
          } else notify("This entry cannot be added to this sheet.");
          return;
        }
        change(id, 1);
      };
      const items = data.properties[inv];
      if (Array.isArray(items))
        for (const id of items) {
          const row = el(section, "div", "", "entityLine");
          const q = w.pages.get(id);
          const equip = el(row, "input");
          equip.type = "checkbox";
          equip.title = "Equipped";
          const worn = new Set<string>(
            (data.properties["standard.equipped"] ?? []) as string[],
          );
          equip.checked = worn.has(id);
          equip.onchange = () => {
            if (equip.checked) worn.add(id);
            else worn.delete(id);
            data.properties["standard.equipped"] = [...worn];
            save();
            draw();
          };
          btn(row, q?.title ?? "Missing item", () => {
            if (q) inspect(q);
          });
          btn(row, "−", () => change(id, -1));
          el(row, "b", String(data.quantities?.[inv]?.[id] ?? 1));
          btn(row, "+", () => change(id, 1));
        }
    }
    if (w.referee && spec.placeable && !t) {
      const config = el(body, "details");
      el(config, "summary", "Token appearance");
      const style = p.tokenStyle ?? {};
      const controls = el(config, "div", "", "entityLine");
      const icon = btn(controls, "", () =>
        pick(formats, async (file) => {
          const art = assetId(await readImage(file));
          if (!win.isConnected || !editable()) return;
          setImage(w, p, "Token", art);
          save();
          draw();
        }),
      );
      icon.title = "Choose token image";
      photo(icon, portraitArt(w, p, "Token") || portraitArt(w, p), p.title);
      const size = el(controls, "select");
      size.ariaLabel = "Token size";
      for (let i = 1; i <= 6; i++)
        size.add(new Option(i + " × " + i, String(i)));
      size.value = String(style.size ?? 1);
      const ring = el(controls, "input");
      ring.type = "color";
      ring.ariaLabel = "Ring color";
      ring.value = style.color ?? "#85efcd";
      size.onchange = ring.onchange = () => {
        style.color = ring.value;
        style.size = Number(size.value);
        p.tokenStyle = style;
        save();
      };
      btn(config, "Use portrait", () => {
        setImage(w, p, "Token", "");
        save();
        draw();
      });
    }
    const links = el(body, "div", "", "entityLine links");
    if (t && w.referee) btn(links, "Promote to page", () => scene!.convert(t!));
    const notesId = findSection(w.docs.get(p.id)!, "Player Notes")?.direct.find(
      (n) => n.type === "databaseView",
    )?.attrs?.objectId;
    const notes = w.pages.get(notesId);
    if (notes?.database) btn(links, "Player Notes", () => open(notes));
    btn(links, "Open in Notebook", () =>
      open(w.pages.get(t?.instance?.id ?? "") ?? p, "document"),
    );
    body.scrollTop = scroll;
  }

  return draw;
}

export function openPageSheet(
  w: Workspace,
  p: Page,
  open: (page: Page, view?: "document" | "board") => void,
  refresh: () => void,
) {
  if (
    (!w.list.includes(p) && !w.list.includes(w.owner(p.id)?.root!)) ||
    p.boardOnly
  )
    return;
  const spec = sheetFor(w, p.typeId);
  if (!spec) return open(p, "document");
  if (spec.open && w.enabled(definition(p).packageId ?? ""))
    return spec.open(w, p, refresh);
  const existing = Array.from(
    document.querySelectorAll<HTMLDialogElement>("dialog.standardSheet[open]"),
  ).find((d) => d.dataset.page === p.id);
  if (existing) {
    existing.focus();
    return;
  }
  const dialog = el(document.body, "dialog", "", "standardSheet");
  dialog.dataset.page = p.id;
  dialog.ariaLabel = p.title + " · Sheet";
  const head = el(dialog, "div", "", "heading");
  el(head, "strong", p.title);
  btn(head, "Close", () => dialog.close());
  const win = el(dialog, "div", "", "sheet");
  let dirty = false;
  const draw = standardSheet(
    win,
    w,
    p,
    (page, view) => {
      dialog.close();
      open(page, view);
    },
    (page) => {
      w.commit(page);
      dirty = true;
      head.firstChild!.textContent = page.title;
    },
    (page) => openPageSheet(w, page, open, () => draw()),
  );
  const sync = () => {
    if (
      w.pages.get(p.id) !== p ||
      (!w.list.includes(p) && !w.list.includes(w.owner(p.id)?.root!))
    )
      dialog.close();
    else if (dialog.open) draw();
  };
  window.addEventListener("property-update", sync);
  dialog.onclose = () => {
    dialog.remove();
    window.removeEventListener("property-update", sync);
    if (dirty && w.active === p) refresh();
  };
  draw();
  dialog.showModal();
}
