import { tracker } from "./tracker";
import { diceTray } from "./tray";
import { artwork, readSheet } from "./sections";
import { entry } from "./library";
import { entities, entityDrag } from "./entityUI";
import { sheetFor } from "./entities";
import Phaser from "phaser";
import {
  createIcons,
  Map as MapIcon,
  Settings,
  ChevronDown,
  Undo2,
  Redo2,
  MousePointer2,
  Hand,
  Ruler,
  Magnet,
  ChevronUp,
  Plus,
  Minus,
  Keyboard,
  Scan,
  Crosshair,
  X,
} from "lucide";
import "./style.css";
import {
  Board,
  newBoard,
  parseBoard,
  type Token,
  type BoardData,
} from "./model";
import { Workspace, portable, assetId } from "./storage";
import { uid, type Page } from "./packages/registry";
import { Table, url, type Tool } from "./view";
export const icons = (root: HTMLElement) =>
  createIcons({
    root,
    icons: {
      Map: MapIcon,
      Settings,
      ChevronDown,
      Undo2,
      Redo2,

      MousePointer2,
      Hand,
      Ruler,

      Magnet,
      ChevronUp,
      Plus,
      Minus,
      Keyboard,
      Scan,
      Crosshair,
      X,
    },
  });
export const $ = (id: string) => document.getElementById(id)!;
export const click = (id: string, fn: () => void) => ($(id).onclick = fn);
export const dialog = document.querySelector("dialog")!,
  form = document.querySelector("form")!;
const output = document.querySelector("output")!;
let timer = 0;
export function notify(message: string) {
  output.textContent = message;
  output.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => (output.hidden = true), 2500);
}
export function modal(title: string, body: string, submit?: () => void) {
  form.innerHTML =
    '<div class="heading"><b id="modalTitle">' +
    title +
    '</b><div class="spacer"></div><button type="button" id="close" title="Close"><i data-lucide="x"></i></button></div>' +
    body;
  form.onsubmit = (e) => {
    e.preventDefault();
    submit?.();
  };
  click("close", () => dialog.close());
  icons(form);
  dialog.showModal();
}
export const input = (id: string) => $(id) as HTMLInputElement;
const file = input("file");
export function pick(accept: string, cb: (f: File) => Promise<void>) {
  file.value = "";
  file.accept = accept;
  file.onchange = async () => {
    const f = file.files?.[0];
    if (f)
      try {
        await cb(f);
      } catch {
        notify("Unable to open this file.");
      }
  };
  file.click();
}
export async function readImage(f: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(f.type))
    throw Error();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(f);
  });
  const im = new Image();
  im.src = data;
  await im.decode();
  return data;
}
export const formats = "image/png,image/jpeg,image/webp";

type Camera = { center: { x: number; y: number }; zoom: number };
const toolsByScene = new Map<string, { tool: Tool; selected: string }>();
const cameras = new Map<string, Camera>();
const histories = new Map<string, { undo: BoardData[]; redo: BoardData[] }>();
export function mountBoard(
  host: HTMLElement,
  ws: Workspace,
  page: Page,
  open: (p: Page, view?: "document" | "board") => void,
  inline: boolean,
) {
  const id = page.boardId!;
  const board = new Board(structuredClone(ws.boards.get(id)!));
  const key = id + (inline ? ":inline" : ":full");
  const table = new Table();
  table.board = board;
  table.canMove = (t) =>
    ws.referee ||
    (!ws.preview && !!(t as Token & { movable?: boolean }).movable);
  function resolveArt(t: Token) {
    const linked = ws.pages.get(t.target?.objectId ?? "");
    return linked && sheetFor(ws, linked.typeId)?.document
      ? artwork(ws, linked)
      : t.art;
  }
  table.resolveArt = resolveArt;
  const shell = document.createElement("div");
  shell.className = "tabletop" + (inline ? " inline" : "");
  shell.tabIndex = 0;
  shell.setAttribute("role", "group");
  shell.setAttribute(
    "aria-label",
    page.title +
      " board. Use brackets to select a token, arrows to move, Enter to edit, Escape to deselect.",
  );
  const live = document.createElement("span");
  live.className = "sr";
  live.setAttribute("role", "status");
  shell.append(live);
  function announce(t: Token) {
    const { step, offsetX, offsetY } = board.data.grid;
    live.textContent = [
      t.name,
      t.properties?.status,
      "column " +
        Math.floor((t.x - offsetX) / step) +
        ", row " +
        Math.floor((t.y - offsetY) / step),
    ]
      .filter(Boolean)
      .join(", ");
  }
  function locate(t: Token) {
    table.cancel();
    table.selected = t.id;
    table.center = { x: t.x, y: t.y };
    render();
    shell.focus({ preventScroll: true });
    announce(t);
  }
  shell.append(
    (
      document.getElementById("tabletop") as HTMLTemplateElement
    ).content.cloneNode(true),
  );
  host.append(shell);
  const $ = (id: string) =>
    shell.querySelector<HTMLElement>("#" + id) ?? document.getElementById(id)!;
  const click = (id: string, fn: () => void) => ($(id).onclick = fn);
  const input = (id: string) => $(id) as HTMLInputElement;
  if (!histories.has(id)) histories.set(id, { undo: [], redo: [] });
  const { undo, redo } = histories.get(id)!;
  let last = structuredClone(board.data);
  let disposed = false;
  if (!ws.referee)
    for (const id of ["add", "sceneSettings", "undo", "redo", "snap"])
      $(id).hidden = true;
  function persist() {
    if (!ws.referee) {
      sync();
      return;
    }
    if (disposed) return;
    board.data.name = page.title;
    ws.setBoard(structuredClone(board.data));
    ws.commit();
    for (const other of listeners.get(id) ?? []) if (other !== sync) other();
  }
  function sync() {
    if (disposed || !ws.boards.has(id)) return;
    undo.length = redo.length = 0;
    library?.sync(true);
    table.cancel();
    board.data = structuredClone(ws.boards.get(id)!);
    last = structuredClone(board.data);
    render();
  }
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id)!.add(sync);
  function flip(t: Token) {
    if (table.canMove(t)) {
      t.flipped = !t.flipped;
      commit();
    }
  }
  shell.addEventListener("locate-token", (e) => {
    const t = board.find((e as CustomEvent).detail);
    if (t) locate(t);
  });
  function commit() {
    if (!ws.referee && ws.remote) {
      const t = board.find(table.selected),
        prev = t && last.tokens.find((x) => x.id === t.id);
      if (
        t &&
        prev &&
        table.canMove(t) &&
        (prev.x !== t.x || prev.y !== t.y || prev.flipped !== t.flipped)
      ) {
        ws.remote.move(
          id,
          t.id,
          t.x,
          t.y,
          prev.flipped !== t.flipped ? t.flipped : undefined,
        );
        const current = ws.boards.get(id)?.tokens.find((x) => x.id === t.id);
        if (current) {
          current.flipped = t.flipped;
          current.x = t.x;
          current.y = t.y;
        }
      }
      sync();
      return;
    }
    undo.push(last);
    if (undo.length > 50) undo.shift();
    redo.length = 0;
    last = structuredClone(board.data);
    persist();
    render();
  }
  function travel(from: BoardData[], to: BoardData[]) {
    const state = from.pop();
    if (!state) return;
    table.cancel();
    to.push(last);
    last = state;
    board.data = structuredClone(last);
    persist();
    render();
  }
  shell.addEventListener("import-scene", () =>
    pick(".gum,.json", async (f) => {
      const data = parseBoard(await f.text());
      if (!disposed) switchBoard(data);
    }),
  );
  shell.addEventListener("sample-scene", () => switchBoard(newBoard(true)));
  function switchBoard(data: BoardData) {
    dialog.close();
    if (ws.boards.has(data.id) || data.id === "current") {
      data.id = uid();
      for (const t of data.tokens) t.id = uid();
    }
    const p = ws.create("table.scene", data.name, page.parentId, data);
    open(p, "board");
  }
  function avatar(el: HTMLElement, t: Token) {
    el.style.borderColor = t.color;
    const art = resolveArt(t);
    el.style.backgroundImage = art ? 'url("' + url(art) + '")' : "none";
    el.textContent = art ? "" : t.name.charAt(0);
  }
  const actions = document.createElement("div");
  actions.className = "selectionBar panel";
  shell.querySelector(".playfield")!.append(actions);
  const library = inline
    ? undefined
    : entities(shell, ws, page, board, table, commit, render, open);
  if (library)
    shell.addEventListener("open-entity", (event) => {
      const target = (event as CustomEvent<Page>).detail;
      if (ws.list.includes(target) && sheetFor(ws, target.typeId)) {
        library.sync();
        library.inspect(target);
      }
    });
  function inspect(t: Token) {
    if (!ws.referee && !ws.pages.has(t.target?.objectId ?? "")) return;
    const linked = ws.pages.get(t.target?.objectId ?? "");
    if (library && linked && sheetFor(ws, linked.typeId))
      library.inspect(linked, t);
    else if (ws.referee) editor(t);
    else if (linked) open(linked, "document");
  }
  const hud = document.createElement("div");
  hud.id = "actorHud";
  if (!inline) host.after(hud);
  function actorHud() {
    if (inline) return;
    hud.replaceChildren();
    const token = ws.referee
      ? board.find(table.selected)
      : board.data.tokens.find((t) => t.target?.objectId === ws.activePC);
    const actor = ws.pages.get(
      (ws.referee ? token?.target?.objectId : ws.activePC) ?? "",
    );
    if (!actor || !ws.editable(actor)) return;
    const spec = sheetFor(ws, actor.typeId);
    if (!spec?.health) return;
    const data = token?.instance ?? readSheet(ws, actor);
    const art = artwork(ws, actor) || token?.art;
    if (art) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = url(art);
      hud.append(img);
    }
    const identity = document.createElement("b");
    identity.textContent = token?.instance ? token.name : actor.title;
    hud.append(identity);
    const [hp, max] = spec.health.map((k) => data.properties[k]);
    const ac = data.properties["standard.ac"];
    if (typeof hp === "number") hud.append(hp + "/" + (max ?? "–") + " HP");
    if (typeof ac === "number") hud.append(" · AC " + ac);
    function add(label: string, fn: () => void) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = fn;
      hud.append(b);
    }
    add("Sheet", () => {
      if (spec.open && !token?.instance) spec.open(ws, actor, render);
      else library?.inspect(actor, token);
    });
    if (token) add("Locate", () => locate(token));
    if (!ws.preview) add("Roll", () => diceTray(undefined, actor));
    if (!ws.referee && ws.remote?.choose && !ws.preview)
      add("Switch", ws.remote.choose);
  }
  window.addEventListener("property-update", actorHud);
  const turns = inline ? undefined : tracker(shell, ws, table, locate, notify);
  function render() {
    turns?.draw();
    actorHud();
    library?.sync();
    const b = board.data;
    actions.replaceChildren();
    const selected = board.find(table.selected);
    if (selected && table.tool === "select") {
      function action(label: string, fn: () => void) {
        const el = document.createElement("button");
        el.textContent = label;
        el.onclick = fn;
        actions.append(el);
      }
      const name = document.createElement("b");
      name.textContent = selected.name;
      actions.append(name);
      const linked = ws.pages.get(selected.target?.objectId ?? "");
      const spec = linked && sheetFor(ws, linked.typeId);
      if (ws.referee)
        action(selected.hidden ? "Reveal" : "Hide", () => {
          selected.hidden = !selected.hidden;
          commit();
          render();
        });
      if (ws.remote && ws.referee)
        action("Control", () => ws.remote!.control(id, selected.id));
      if (!ws.referee) {
        if (linked && ws.editable(linked) && spec)
          action("Sheet", () => inspect(selected));
      } else if (library && spec) {
        action("Sheet", () => inspect(selected));
        if (
          spec.health &&
          Number.isFinite(
            (selected.instance ?? readSheet(ws, linked!)).properties[
              spec.health[0]
            ],
          )
        ) {
          const key = spec.health[0];
          const hp = (selected.instance ?? readSheet(ws, linked!)).properties[
            key
          ];
          action("−", () => library.quick(selected, -1));
          actions.lastElementChild!.setAttribute("aria-label", "Lose health");
          const stat = document.createElement("span");
          stat.textContent = String(hp ?? "–") + " HP";
          actions.append(stat);
          action("+", () => library.quick(selected, 1));
          actions.lastElementChild!.setAttribute("aria-label", "Gain health");
        }
        if (selected.instance)
          action("Promote", () => library.convert(selected));
      } else if (library && (!linked || linked.typeId === "core.page"))
        action(linked ? "Convert note" : "Create character", () =>
          library.convert(selected),
        );
      if (ws.referee && library && !linked)
        action("Assign", () => library.assign(selected));
      if (ws.referee)
        action(linked ? "Placement" : "Edit", () => editor(selected));
      if (table.canMove(selected)) action("Flip", () => flip(selected));
      if (ws.referee) action("Duplicate", () => duplicate(selected));
      const page = ws.pages.get(selected.target?.objectId ?? "");
      if (page) action("Notes", () => open(page, "document"));
      action("×", () => {
        table.selected = "";
        render();
        shell.focus();
      });
      actions.lastElementChild!.setAttribute("aria-label", "Deselect token");
    }
    library?.selection(selected, actions);
    $("name").textContent = page.title;

    input("undo").disabled = !undo.length;
    input("redo").disabled = !redo.length;
    $("count").textContent = String(b.tokens.length);
    $("snap").classList.toggle("active", b.grid.snap);
    $("snap").setAttribute("aria-pressed", String(b.grid.snap));
    $("items").replaceChildren();
    for (const t of b.tokens) {
      const row = document.createElement("div");
      row.className = "token" + (t.id === table.selected ? " selected" : "");
      row.innerHTML =
        '<button title="Edit token"><span class="avatar"></span><b></b></button><button title="Locate token"><i data-lucide="crosshair"></i></button>';
      row.querySelector("b")!.textContent =
        (t.hidden ? "Hidden · " : "") + t.name;
      avatar(row.querySelector("span")!, t);
      const [edit, focus] = row.querySelectorAll("button");
      edit.onclick = () => inspect(t);
      if (!ws.referee) {
        edit.title = "Locate token";
        edit.onclick = () => locate(t);
      }
      edit.setAttribute("aria-label", edit.title + " " + t.name);
      focus.setAttribute("aria-label", "Locate token " + t.name);
      focus.setAttribute("aria-pressed", String(t.id === table.selected));
      focus.onclick = () => locate(t);
      $("items").append(row);
    }
    icons(shell);
    table.invalidate();
  }
  function duplicate(t: Token) {
    const copy = board.add(
      { x: t.x + board.data.grid.step * t.size, y: t.y },
      t,
    );
    table.selected = copy.id;
    commit();
  }
  function remove(t: Token) {
    board.remove(t.id);
    table.selected = "";
    commit();
  }
  function editor(t?: Token, art = "", point = { ...table.center }) {
    const draft = t
      ? { ...t }
      : new Board({ ...board.data, tokens: [...board.data.tokens] }).add(point);
    if (art) draft.art = art;
    modal(
      t ? "Placement settings" : "New marker",
      '<div class="row"><span class="avatar" id="preview"></span><button type="button" id="portrait">Upload portrait</button></div><input id="title" aria-label="Token name" maxlength="60" required pattern=".*\\S.*"><label>Status<input id="status" maxlength="100" placeholder="e.g. Asleep"></label><label>Ring color<input type="color" id="color"></label><label>Size in squares<input type="number" id="size" min="1" max="6" required></label>' +
        (t
          ? '<div class="row"><button type="button" id="duplicate">Duplicate</button><button type="button" id="delete" class="danger">Delete</button></div>'
          : "") +
        '<button class="accent">' +
        (t ? "Save changes" : "Place token") +
        "</button>",
      () => {
        const dest = t || board.add(point);
        const size = +input("size").value,
          resize = dest.size !== size;
        Object.assign(dest, {
          name: input("title").value.trim(),
          size,
          color: input("color").value,
          art: assetId(draft.art),
          properties: { ...draft.properties, status: input("status").value },
        });
        if (resize) board.place(dest, dest);
        table.selected = dest.id;
        dialog.close();
        commit();
      },
    );
    if (draft.target) $("portrait").style.display = "none";
    input("status").value = String(draft.properties?.status ?? "");
    input("title").value = draft.name;
    input("title").select();
    input("color").value = draft.color;
    input("size").value = String(draft.size);
    const preview = () => avatar($("preview"), draft);
    input("color").oninput = () => {
      draft.color = input("color").value;
      preview();
    };
    input("title").oninput = () => {
      draft.name = input("title").value;
      preview();
    };
    preview();
    click("portrait", () =>
      pick(formats, async (f) => {
        draft.art = await readImage(f);
        preview();
      }),
    );
    if (t) {
      click("duplicate", () => {
        dialog.close();
        duplicate(t);
      });
      click("delete", () => {
        dialog.close();
        remove(t);
      });
    }
  }
  function uploadMap() {
    pick(formats, async (f) => {
      const art = await readImage(f);
      if (disposed) return;
      board.data.background = assetId(art);
      dialog.close();
      commit();
      await table.asset(board.data.background)?.decode();
      if (disposed) return;
      table.fit();
    });
  }
  click("boards", () => window.dispatchEvent(new Event("scene-picker")));
  click("sceneSettings", () => {
    modal(
      "Scene settings",
      `
    <label>Scene name<input id="title" required maxlength="60"></label>
    <button type="button" id="configure">Grid & snapping</button>
    <button type="button" id="background">${board.data.background ? "Change" : "Upload"} map</button>
    <button type="button" id="clear">Remove background</button>
    <button type="button" id="sceneNotes">Open scene notes</button>
    <button type="button" id="downloadScene">Export scene (.gum)</button>
    <button class="accent">Save name</button>`,
      () => {
        const title = input("title").value.trim();
        if (!title) return;
        page.title = board.data.name = title;
        ws.commit(page);
        persist();
        render();
        window.dispatchEvent(new Event("page-tree"));
        dialog.close();
      },
    );
    input("title").value = page.title;
    click("configure", gridSettings);
    click("sceneNotes", () => open(page, "document"));
    click("background", uploadMap);
    click("downloadScene", exportScene);
    if (!board.data.background) $("clear").remove();
    else
      click("clear", () => {
        board.data.background = "";
        dialog.close();
        commit();
      });
  });
  function gridSettings() {
    const g = board.data.grid;
    modal(
      "Grid settings",
      '<label>Show grid<input type="checkbox" id="visible"></label><label>Snap tokens<input type="checkbox" id="snapping"></label><label>Square size (px)<input id="step" type="number" min="16" max="300" required></label><label>Horizontal offset<input type="number" id="offsetX" min="-10000" max="10000" required></label><label>Vertical offset<input type="number" id="offsetY" min="-10000" max="10000" required></label><label>Opacity<input type="range" id="opacity"></label><button class="accent">Apply grid</button>',
      () => {
        for (const key of keys) g[key] = input(key).valueAsNumber;
        g.visible = input("visible").checked;
        g.snap = input("snapping").checked;
        dialog.close();
        commit();
      },
    );
    const keys = ["step", "offsetX", "offsetY", "opacity"] as const;
    for (const key of keys) input(key).value = String(g[key]);
    input("visible").checked = g.visible;
    input("snapping").checked = g.snap;
  }
  function exportScene() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            portable({
              ...board.data,
              name: page.title,
              tokens: board.data.tokens.map((t) => ({
                ...t,
                art: resolveArt(t),
              })),
            }),
          ),
        ],
        {
          type: "application/octet-stream",
        },
      ),
    );
    a.download = page.title + ".gum";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  click("undo", () => travel(undo, redo));
  click("redo", () => travel(redo, undo));

  click("add", () => editor());
  if (inline) $("add").remove();

  click("snap", () => {
    board.data.grid.snap = !board.data.grid.snap;
    commit();
    notify(board.data.grid.snap ? "Snap enabled" : "Free movement");
  });
  const aside = shell.querySelector("aside")!;

  function compact() {
    if (inline) {
      aside.classList.add("closed");
      $("collapse").setAttribute("aria-expanded", "false");
      $("collapse").title = "Show tokens";
    }
  }
  compact();
  window.addEventListener("resize", compact);
  click("collapse", () => {
    const closed = aside.classList.toggle("closed");
    $("collapse").setAttribute("aria-expanded", String(!closed));
    $("collapse").title = closed ? "Show tokens" : "Collapse tokens";
  });
  click("minus", () => table.scaleAt(table.zoom / 1.2));
  click("plus", () => table.scaleAt(table.zoom * 1.2));
  click("percent", () => table.scaleAt(1));
  click("fit", () => table.fit());
  click("help", () =>
    modal(
      "Controls",
      "<label>Cycle tokens<b>[ / ]</b></label><label>Move token<b>Drag or arrows</b></label><label>Edit / deselect<b>Enter / Esc</b></label><label>Pan without selection<b>Arrows</b></label><label>Zoom<b>+ / −</b></label><label>Open sheet<b>Double-click or Enter</b></label><label>Edit token<b>Selection or Scene Contents</b></label><label>Pan<b>Drag empty space</b></label><label>Zoom<b>Scroll or pinch</b></label><label>Select / Pan / Measure<b>V / H / M</b></label><label>Entity Browser<b>T</b></label><label>Duplicate<b>Ctrl / ⌘ D</b></label><label>Delete selected<b>Delete</b></label><label>Toggle snap<b>S</b></label><label>Ignore snap<b>Alt + drag</b></label><label>Flip token<b>F</b></label><label>Recenter<b>Shift + F</b></label><label>Board files<b>Scene menu & settings</b></label>",
    ),
  );
  const tools = shell.querySelectorAll<HTMLButtonElement>("[data-tool]");
  function select(tool: Tool) {
    if (table.tool !== tool) {
      table.tool = tool;
      render();
    }
    tools.forEach((el) => {
      el.classList.toggle("active", el.dataset.tool === tool);
      el.setAttribute("aria-pressed", String(el.dataset.tool === tool));
    });
  }
  tools.forEach((el) => (el.onclick = () => select(el.dataset.tool as Tool)));
  const previous = toolsByScene.get(key);
  table.selected = previous?.selected ?? "";
  select(previous?.tool ?? "select");
  shell.addEventListener(
    "pointerdown",
    (e) => {
      if (!(e.target as Element).closest(".entityDrawer,.sheet,.turnTracker"))
        shell.focus({ preventScroll: true });
    },
    true,
  );
  shell.onkeydown = (e) => {
    e.stopPropagation();
    if ((e.target as Element).closest(".entityDrawer,.sheet,.turnTracker"))
      return;
    if (dialog.open || e.altKey || (e.repeat && !e.key.startsWith("Arrow")))
      return;
    const key = e.key.toLowerCase(),
      t = board.find(table.selected);
    if (e.ctrlKey || e.metaKey) {
      if (ws.referee && key === "z") {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      }
      if (ws.referee && key === "d" && t) {
        e.preventDefault();
        duplicate(t);
      }
      return;
    }
    if (e.target === shell) {
      const { tokens, grid } = board.data;
      if (key === "[" || key === "]") {
        e.preventDefault();
        if (!tokens.length) {
          live.textContent = "No tokens";
          return;
        }
        const start = t ? tokens.indexOf(t) : key === "]" ? -1 : 0;
        locate(
          tokens[
            (start + (key === "]" ? 1 : -1) + tokens.length) % tokens.length
          ],
        );
        return;
      }
      if (key === "enter" && t) {
        e.preventDefault();
        inspect(t);
        return;
      }
      if (["+", "=", "-"].includes(key)) {
        e.preventDefault();
        $(key === "-" ? "minus" : "plus").click();
        return;
      }
      const dx = Number(key === "arrowright") - Number(key === "arrowleft");
      const dy = Number(key === "arrowdown") - Number(key === "arrowup");
      if (dx || dy) {
        e.preventDefault();
        table.cancel();
        const target = t ?? table.center;
        const point = {
          x: target.x + grid.step * dx,
          y: target.y + grid.step * dy,
        };
        if (t) {
          if (!table.canMove(t)) return;
          board.place(t, point, true);
          if (
            Math.abs(t.x - table.center.x) * table.zoom >
              table.scale.width * 0.4 ||
            Math.abs(t.y - table.center.y) * table.zoom >
              table.scale.height * 0.4
          )
            table.center = point;
          commit();
          announce(t);
        } else {
          table.center = point;
          table.invalidate();
        }
        return;
      }
    }
    if (key === "escape") {
      live.textContent = "Selection cleared";
      table.cancel();
      table.selected = "";
      select("select");
      render();
    }
    if (ws.referee && key === "delete" && t) remove(t);
    if (key === "v") select("select");
    if (key === "h") select("hand");
    if (key === "m") select("measure");
    if (ws.referee && key === "s") $("snap").click();
    if (key === "f") {
      if (e.shiftKey) table.fit();
      else if (t) flip(t);
    }
    if (key === "t") library?.show(true);
  };
  const area = $("surface");
  area.ondragover = (e) => e.preventDefault();
  area.ondrop = async (e) => {
    e.preventDefault();
    if (!ws.referee) return;
    const f = e.dataTransfer?.files[0];
    const r = area.getBoundingClientRect(),
      point = table.toWorld({ x: e.clientX - r.left, y: e.clientY - r.top });
    const key = e.dataTransfer?.getData(entityDrag) ?? "";
    let entity = ws.pages.get(key);
    const ref = entry(ws, key);
    if (library && ref?.copy && sheetFor(ws, ref.typeId)?.placeable) {
      entity = ref.copy(ws);
      ws.commit(entity);
      window.dispatchEvent(new Event("page-tree"));
    }
    if (library && entity) {
      library.add(entity, point);
      return;
    }
    if (!f) return;
    try {
      const data = await readImage(f);
      if (!disposed) {
        const marker = board.add(point);
        marker.art = assetId(data);
        marker.name =
          f.name
            .replace(/\.[^.]+$/, "")
            .trim()
            .slice(0, 60) || "Marker";
        select("select");
        table.selected = marker.id;
        commit();
      }
    } catch {
      notify("Drop a PNG, WebP or JPEG portrait.");
    }
  };
  if (inline) window.addEventListener("art-change", render);
  table.onChange = commit;
  table.onSelect = render;
  table.edit = inspect;
  table.onZoom = () => {
    $("percent").textContent = Math.round(table.zoom * 100) + "%";
  };
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    parent: area,
    scene: table,
    scale: { mode: Phaser.Scale.RESIZE },
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false },
    banner: false,
  });
  render();

  const observer = new ResizeObserver(() => {
    if (!disposed) library?.fit();
    if (!disposed && area.clientWidth && game.isBooted)
      game.scale.resize(area.clientWidth, area.clientHeight);
  });
  observer.observe(area);
  table.ready = () => {
    const old = cameras.get(key);
    if (old) {
      table.center = { ...old.center };
      table.zoom = old.zoom;
      table.onZoom();
      table.invalidate();
    } else if (board.data.background)
      table
        .asset(board.data.background)
        ?.decode()
        .then(() => {
          if (!disposed) table.fit();
        })
        .catch(() => {});
  };
  document.fonts.ready.then(() => table.invalidate());
  requestAnimationFrame(() => {
    if (!disposed) {
      icons(shell);
      if (!inline) shell.focus({ preventScroll: true });
    }
  });
  return () => {
    toolsByScene.set(key, { tool: table.tool, selected: table.selected });
    window.removeEventListener("art-change", render);
    hud.remove();
    window.removeEventListener("property-update", actorHud);
    turns?.dispose();
    disposed = true;
    if (game.canvas)
      cameras.set(key, { center: { ...table.center }, zoom: table.zoom });
    listeners.get(id)?.delete(sync);
    window.removeEventListener("resize", compact);
    observer.disconnect();
    game.destroy(true);
    shell.remove();
  };
}
const listeners = new Map<string, Set<() => void>>();

export function syncBoard(id: string) {
  for (const refresh of listeners.get(id) ?? []) refresh();
}
