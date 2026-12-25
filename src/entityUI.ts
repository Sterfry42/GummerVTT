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
function movable(win: HTMLElement, grip: HTMLElement, area: HTMLElement) {
  grip.onpointerdown = (e) => {
    if ((e.target as Element).closest("button")) return;
    grip.setPointerCapture(e.pointerId);
    const x = win.offsetLeft - e.clientX,
      y = win.offsetTop - e.clientY;
    grip.onpointermove = (m) => {
      win.style.left =
        Math.max(
          0,
          Math.min(area.clientWidth - win.offsetWidth, x + m.clientX),
        ) + "px";
      win.style.top =
        Math.max(
          0,
          Math.min(area.clientHeight - win.offsetHeight, y + m.clientY),
        ) + "px";
    };
    grip.onlostpointercapture = () => (grip.onpointermove = null);
  };
}
export const entityDrag = "application/x-gummer-page";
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
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Find an entity…";
  search.ariaLabel = "Find an entity";
  records.before(search);
  const windows = new Map<
    string,
    { node: HTMLElement; draw: () => void; token?: Token; page: Page }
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
  const chatTab = document.getElementById("chatTab")!;
  const chat = btn(panels.menu, "Chat", () => {
    panels.menu.hidePopover();
    chatTab.click();
  });
  panels.menu.addEventListener("beforetoggle", () => {
    chat.ariaPressed = chatTab.ariaPressed;
  });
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
  function selection(t: Token | undefined, actions: HTMLElement) {
    inspector.replaceChildren();
    if (!t) {
      el(inspector, "p", "Select a token to inspect it.");
      return;
    }
    el(inspector, "strong", t.name);
    el(
      inspector,
      "p",
      [
        t.target ? "Linked token" : "Marker",
        t.hidden ? "Hidden" : "Visible",
        t.flipped ? "Flipped" : "",
        t.properties?.status,
      ]
        .filter(Boolean)
        .join(" · "),
    );
    el(
      inspector,
      "p",
      "X " + Math.round(t.x) + "   Y " + Math.round(t.y) + " · Size " + t.size,
    );
    const hp = actions.querySelector("span");
    if (hp) el(inspector, "p", hp.textContent!);
    for (const action of actions.querySelectorAll("button")) {
      const b = btn(inspector, action.textContent!, () => action.click());
      b.ariaLabel = action.ariaLabel || b.textContent;
    }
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
  search.oninput = filter.onchange = () => list();
  if (w.layout.panels?.entities?.pinned) list();
  function add(p: Page, point: Point = table.center, n = 1) {
    if (!sheetFor(w, p.typeId)?.placeable) return;
    const step = board.data.grid.step * (p.tokenStyle?.size ?? 1);
    const cols = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++)
      table.selected = place(w, board, p, {
        x: point.x + step * ((i % cols) - Math.floor(cols / 2)),
        y:
          point.y +
          step * (Math.floor(i / cols) - Math.floor((n - 1) / cols / 2)),
      }).id;
    touch(p);
    commit();
    list();
    if (area.clientWidth < 680) {
      show(false);
      for (const { node } of windows.values()) node.remove();
      windows.clear();
    }
  }
  function list() {
    rememberedFilter = filter.value;
    records.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const found = group
      ? []
      : pages().filter(
          (p) =>
            (!filter.value ||
              (filter.value === "recent"
                ? recent.includes(p.id)
                : isType(p.typeId, filter.value))) &&
            p.title.toLowerCase().includes(query),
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
        if (placeable || ref.give) {
          b.draggable = true;
          b.title = placeable
            ? "Drag to place a campaign copy"
            : "Drag onto a compatible character sheet";
          b.ondragstart = (e) => e.dataTransfer!.setData(entityDrag, ref.id);
        }
      }
      if (found.length) el(records, "small", "Campaign");
    }
    if (!found.length && !hits.length)
      el(records, "p", "No matches. Try another filter or create an entity.");
    for (const p of found) {
      const spec = sheetFor(w, p.typeId)!;
      const row = el(records, "div", "", "entityLine entry");
      const b = btn(row, "", () => inspect(p));
      photo(b, spec.document ? portraitArt(w, p) : p.cover, p.title);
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
      b.draggable = w.referee;
      b.ondragstart = (e) => {
        e.dataTransfer!.setData(entityDrag, p.id);
        e.dataTransfer!.effectAllowed = "copy";
      };
      if (w.referee && spec.placeable)
        btn(row, "+", () => add(p)).title = "Place at map center";
      if (!w.referee) continue;
      const more = btn(row, "⋯", () => menu(p));
      more.ariaLabel = "Actions for " + p.title;
      row.oncontextmenu = (e) => {
        e.preventDefault();
        menu(p);
      };
    }
  }
  function menu(p: Page) {
    modal("Entity actions", "");
    const form = dialog.querySelector("form")!;
    el(form, "b", p.title);
    btn(form, "Open sheet", () => {
      dialog.close();
      inspect(p);
    });
    btn(form, "Open in Notebook", () => open(p, "document"));
    btn(form, "Duplicate", () => {
      dialog.close();
      const copy = w.duplicate(p);
      changed(copy);
      inspect(copy);
    });
    if (sheetFor(w, p.typeId)?.placeable) {
      const label = el(form, "label", "Quantity");
      const qty = el(label, "input");
      qty.type = "number";
      qty.min = "1";
      qty.max = "30";
      qty.value = "1";
      btn(
        form,
        "Place on scene",
        () => {
          if (!qty.reportValidity() || !qty.value) return;
          dialog.close();
          add(p, table.center, qty.valueAsNumber);
        },
        "accent",
      );
    }
  }
  function close(key: string) {
    windows.get(key)?.node.remove();
    windows.delete(key);
  }
  function fit() {
    for (const { node } of windows.values()) {
      node.style.left =
        Math.max(
          0,
          Math.min(node.offsetLeft, area.clientWidth - node.offsetWidth),
        ) + "px";
      node.style.top =
        Math.max(
          0,
          Math.min(node.offsetTop, area.clientHeight - node.offsetHeight),
        ) + "px";
    }
  }
  function sync(remote = false) {
    for (const [key, win] of windows) {
      if (remote && !win.token) win.draw();
      if (
        win.token &&
        (!board.data.tokens.includes(win.token) ||
          win.token.target?.objectId !== win.page.id ||
          !win.token.instance)
      )
        close(key);
    }
  }
  function convert(t: Token) {
    const existing = w.pages.get(t.target?.objectId ?? "");
    const select = document.createElement("select");
    select.ariaLabel = "Character type";
    select.add(new Option("NPC", "core.npc"));
    for (const [id, t] of options)
      if (isType(id, "core.pc")) select.add(new Option(t.label, id));
    ask(
      t.instance
        ? "Promote to character"
        : existing
          ? "Convert linked note"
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
      select,
    );
  }
  function quick(t: Token, by: number) {
    const p = w.pages.get(t.target?.objectId ?? "");
    if (!p) return;
    const pair = sheetFor(w, p.typeId)?.health;
    if (!pair) return;
    const data = sheetData(w, p, t);
    const [key, max] = pair;
    data.properties[key] = Math.max(
      0,
      Math.min(
        Number(data.properties[max] ?? Infinity),
        Number(data.properties[key] ?? 0) + by,
      ),
    );
    if (t.instance) commit();
    else {
      writeSheet(w, p, data);
      changed(p);
    }
    windows.get(t.instance?.id ?? p.id)?.draw();
  }
  function inspect(p: Page, t?: Token) {
    if (!w.editable(p)) {
      open(p, "document");
      return;
    }
    const spec = sheetFor(w, p.typeId);
    if (!spec) return;
    if (!t?.instance) t = undefined;
    const key = t?.instance?.id ?? p.id;
    touch(p);
    if (area.clientWidth < 680) show(false);
    const previous = windows.get(key);
    if (previous) {
      for (const other of windows.values()) other.node.style.zIndex = "6";
      previous.node.style.zIndex = "7";
      previous.draw();
      previous.node.focus();
      return;
    }
    const win = el(area, "section", "", "sheet panel");
    for (const other of windows.values()) other.node.style.zIndex = "6";
    win.style.zIndex = "7";
    window.dispatchEvent(new CustomEvent("workspace-panel", { detail: win }));
    win.tabIndex = -1;
    win.ariaLabel = p.title;
    const offset = (windows.size % 5) * 24;
    win.style.left =
      Math.max(
        4,
        Math.min(area.clientWidth - win.offsetWidth - 6, 80 + offset),
      ) + "px";
    win.style.top = Math.min(12 + offset, area.clientHeight / 4) + "px";
    win.style.maxHeight = "calc(100% - " + (20 + offset) + "px)";
    const grip = el(win, "div", "", "entityLine gripSheet");
    el(grip, "b", t ? "Encounter · " + p.title : definition(p).label);
    if (!t)
      btn(grip, "Pin", () =>
        window.dispatchEvent(new CustomEvent("pin-entity", { detail: p.id })),
      );
    btn(grip, "×", () => close(key)).ariaLabel = "Close sheet";
    movable(win, grip, area);
    win.onpointerdown = () => {
      for (const other of windows.values()) other.node.style.zIndex = "6";
      win.style.zIndex = "7";
    };
    win.onkeydown = (e) => {
      if (e.key === "Escape") close(key);
    };
    const body = el(win, "div", "", "sheetBody");
    function draw() {
      const spec = sheetFor(w, p.typeId)!;
      const data = sheetData(w, p, t);
      const scroll = body.scrollTop;
      body.replaceChildren();
      function save() {
        if (t) {
          saveInstance(t, data);
          commit();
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
          if (!shell.isConnected) return;
          if (spec.document) setImage(w, p, "Portrait", art);
          else p.cover = art;
          save();
          draw();
        }),
      );
      portrait.title = "Change portrait";
      photo(portrait, spec.document ? portraitArt(w, p) : p.cover, data.title);
      portrait.disabled = !!t;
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
      const pc = w.enabled(definition(p).packageId ?? "") && spec.open;
      if (pc)
        btn(
          body,
          "Open character sheet",
          () =>
            pc(w, p, () => {
              changed(p);
              draw();
            }),
          "folioOpen",
        );
      if (w.enabled("five.revised") && p.typeId === "five.npc")
        void checks(w, body, data);
      for (const f of pc ? [] : spec.fields) {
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
      const inv = spec.inventory;
      if (!spec.document) {
        for (const node of w.docs.get(p.id)?.content ?? []) {
          const text = words(node).trim();
          if (text) el(body, node.type === "heading" ? "h4" : "p", text);
        }
      }
      const story =
        spec.document && findSection(w.docs.get(p.id)!, "Backstory");
      if (story && story.body.some((n) => words(n))) {
        const bio = el(body, "details");
        el(bio, "summary", "Backstory");
        for (const n of story.body)
          if (words(n)) el(bio, n.type === "heading" ? "h4" : "p", words(n));
      }
      if (inv && (!spec.document || Array.isArray(data.properties[inv]))) {
        const section = el(body, "div", "", "pack");
        el(section, "b", "Inventory");
        const selector = el(section, "select");
        selector.ariaLabel = "Add item";
        selector.add(new Option("Add or drop an item…", ""));
        for (const q of pages().filter((q) => isItem(q.typeId)))
          selector.add(new Option(q.title, q.id));
        function change(id: string, n: number) {
          if (!isItem(w.pages.get(id)?.typeId) && n > 0) return;
          adjustItem(data, inv!, id, n);
          save();
          draw();
        }
        selector.onchange = () => change(selector.value, 1);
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
              render();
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
            if (!shell.isConnected) return;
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
      if (t) btn(links, "Promote to NPC", () => convert(t!));
      else if (w.referee && spec.placeable)
        btn(links, "Place", () => add(p), "accent");
      const notesId = findSection(
        w.docs.get(p.id)!,
        "Player Notes",
      )?.direct.find((n) => n.type === "databaseView")?.attrs?.objectId;
      const notes = w.pages.get(notesId);
      if (notes?.database) btn(links, "Player Notes", () => open(notes));
      btn(links, t ? "Definition" : "Notebook", () => open(p, "document"));
      body.scrollTop = scroll;
    }
    windows.set(key, { node: win, draw, token: t, page: p });
    draw();
    win.focus({ preventScroll: true });
  }
  function assign(t: Token) {
    modal(
      "Assign existing entity",
      '<select id="assignment" aria-label="Character"></select><button class="accent">Assign</button>',
      () => {
        const p = w.pages.get(select.value);
        if (!p) return;
        if (!portraitArt(w, p) && !portraitArt(w, p, "Token") && t.art) {
          setImage(w, p, "Portrait", t.art);
          w.commit(p);
        }
        bind(w, t, p);
        t.name = p.title;
        dialog.close();
        commit();
      },
    );
    const select = dialog.querySelector<HTMLSelectElement>("#assignment")!;
    for (const p of pages())
      if (sheetFor(w, p.typeId)?.placeable)
        select.add(new Option(p.title, p.id));
    if (!select.options.length) {
      dialog.close();
      notify("Create a character in Entities first");
    }
  }
  return { selection, inspect, quick, convert, add, sync, fit, assign, show };
}
