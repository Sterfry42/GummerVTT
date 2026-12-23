import Phaser from "phaser";
import {
  createIcons,
  Map as MapIcon,
  ChevronDown,
  Undo2,
  Redo2,
  Grid2x2,
  Download,
  MousePointer2,
  Hand,
  Ruler,
  ImagePlus,
  UserRoundPlus,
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
import { restore, save } from "./storage";
import { Table, url, type Tool } from "./view";
const icons = () =>
  createIcons({
    icons: {
      Map: MapIcon,
      ChevronDown,
      Undo2,
      Redo2,
      Grid2x2,
      Download,
      MousePointer2,
      Hand,
      Ruler,
      ImagePlus,
      UserRoundPlus,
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
const $ = (id: string) => document.getElementById(id)!;
const click = (id: string, fn: () => void) => ($(id).onclick = fn);
const dialog = document.querySelector("dialog")!,
  form = document.querySelector("form")!;
const output = document.querySelector("output")!;
let timer = 0;
function notify(message: string) {
  output.textContent = message;
  output.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => (output.hidden = true), 2500);
}
function modal(title: string, body: string, submit?: () => void) {
  form.innerHTML =
    '<div class="heading"><b>' +
    title +
    '</b><div class="spacer"></div><button type="button" id="close" title="Close"><i data-lucide="x"></i></button></div>' +
    body;
  form.onsubmit = (e) => {
    e.preventDefault();
    submit?.();
  };
  click("close", () => dialog.close());
  icons();
  dialog.showModal();
}
const input = (id: string) => $(id) as HTMLInputElement;
const file = input("file");
function pick(accept: string, cb: (f: File) => Promise<void>) {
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
async function readImage(f: File) {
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
const formats = "image/png,image/jpeg,image/webp";
async function start() {
  const board = new Board(
    (await restore().catch(() => undefined)) ?? newBoard(true),
  );
  const table = new Table();
  table.board = board;
  const undo: BoardData[] = [],
    redo: BoardData[] = [];
  let last = structuredClone(board.data),
    revision = 0;
  function persist() {
    const rev = ++revision;
    $("saved").textContent = "Saving…";
    save(last)
      .then(() => {
        if (rev === revision) $("saved").textContent = "Saved locally";
      })
      .catch(() => {
        $("saved").textContent = "Save failed";
        notify("Local save failed. Export a copy.");
      });
  }
  function commit() {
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
  function switchBoard(data: BoardData) {
    dialog.close();
    table.cancel();
    table.selected = "";
    board.data = data;
    commit();
    table.fit();
  }
  function avatar(el: HTMLElement, t: Token) {
    el.style.borderColor = t.color;
    el.style.backgroundImage = t.art ? 'url("' + url(t.art) + '")' : "none";
    el.textContent = t.art ? "" : t.name.charAt(0);
  }
  function render() {
    const b = board.data;
    $("name").textContent = b.name;
    document.title = b.name + " · Gummer";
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
      row.querySelector("b")!.textContent = t.name;
      avatar(row.querySelector("span")!, t);
      const [edit, focus] = row.querySelectorAll("button");
      edit.onclick = () => editor(t);
      focus.onclick = () => {
        table.selected = t.id;
        table.center = { x: t.x, y: t.y };
        render();
      };
      $("items").append(row);
    }
    icons();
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
      t ? "Edit token" : "Add token",
      '<div class="row"><span class="avatar" id="preview"></span><button type="button" id="portrait">Upload portrait</button></div><input id="title" aria-label="Token name" maxlength="60" required pattern=".*\\S.*"><label>Ring color<input type="color" id="color"></label><label>Size in squares<input type="number" id="size" min="1" max="6" required></label>' +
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
          art: draft.art,
        });
        if (resize) board.place(dest, dest);
        table.selected = dest.id;
        dialog.close();
        commit();
      },
    );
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
      board.data.background = art;
      dialog.close();
      commit();
      await table.asset(art)?.decode();
      table.fit();
    });
  }
  click("boards", () => {
    modal(
      "Board",
      '<input id="title" required maxlength="60" aria-label="Board name" pattern=".*\\S.*"><button class="accent">Rename board</button><hr><button type="button" id="load">Import .gum</button><button type="button" id="blank">New blank board</button><button type="button" id="demo">Open sample board</button><button type="button" id="clear">Remove background</button><small>Export before switching to keep a separate copy. Only the current board is autosaved.</small>',
      () => {
        board.data.name = input("title").value.trim();
        dialog.close();
        commit();
      },
    );
    input("title").value = board.data.name;
    click("load", () =>
      pick(".gum,.json", async (f) => {
        const data = parseBoard(await f.text());
        switchBoard(data);
        await table.asset(data.background)?.decode();
        table.fit();
      }),
    );
    click("blank", () => switchBoard(newBoard()));
    click("demo", () => switchBoard(newBoard(true)));
    click("clear", () => {
      board.data.background = "";
      dialog.close();
      commit();
    });
  });
  click("grid", () => {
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
  });
  click("export", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(board.data)], {
        type: "application/octet-stream",
      }),
    );
    a.download = board.data.name + ".gum";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
  click("undo", () => travel(undo, redo));
  click("redo", () => travel(redo, undo));
  click("map", uploadMap);
  click("create", () => editor());
  click("add", () => editor());
  click("snap", () => {
    board.data.grid.snap = !board.data.grid.snap;
    commit();
    notify(board.data.grid.snap ? "Snap enabled" : "Free movement");
  });
  const aside = document.querySelector("aside")!;
  function compact() {
    if (innerWidth < 800) {
      aside.classList.add("closed");
      document.getElementById("collapse")!.title = "Show tokens";
    }
  }
  compact();
  window.addEventListener("resize", compact);
  click("collapse", () => {
    const closed = aside.classList.toggle("closed");
    $("collapse").title = closed ? "Show tokens" : "Collapse tokens";
  });
  click("minus", () => table.scaleAt(table.zoom / 1.2));
  click("plus", () => table.scaleAt(table.zoom * 1.2));
  click("percent", () => table.scaleAt(1));
  click("fit", () => table.fit());
  click("help", () =>
    modal(
      "Controls",
      "<label>Move token<b>Drag</b></label><label>Edit token<b>Double-click or list</b></label><label>Pan<b>Drag empty space</b></label><label>Zoom<b>Scroll or pinch</b></label><label>Select / Pan / Measure<b>V / H / M</b></label><label>Add token<b>T</b></label><label>Duplicate<b>Ctrl / ⌘ D</b></label><label>Delete selected<b>Delete</b></label><label>Toggle snap<b>S</b></label><label>Ignore snap<b>Alt + drag</b></label><label>Recenter<b>F</b></label><label>Board files<b>Click board name</b></label>",
    ),
  );
  const tools = document.querySelectorAll<HTMLButtonElement>("[data-tool]");
  function select(tool: Tool) {
    table.tool = tool;
    tools.forEach((el) => {
      el.classList.toggle("active", el.dataset.tool === tool);
      el.setAttribute("aria-pressed", String(el.dataset.tool === tool));
    });
  }
  tools.forEach((el) => (el.onclick = () => select(el.dataset.tool as Tool)));
  select("select");
  window.onkeydown = (e) => {
    if (dialog.open || e.repeat) return;
    const key = e.key.toLowerCase(),
      t = board.find(table.selected);
    if (e.ctrlKey || e.metaKey) {
      if (key === "z") {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      }
      if (key === "d" && t) {
        e.preventDefault();
        duplicate(t);
      }
      return;
    }
    if (key === "escape") {
      table.cancel();
      table.selected = "";
      select("select");
      render();
    }
    if (key === "delete" && t) remove(t);
    if (key === "v") select("select");
    if (key === "h") select("hand");
    if (key === "m") select("measure");
    if (key === "s") $("snap").click();
    if (key === "f") table.fit();
    if (key === "t") editor();
  };
  const area = $("surface");
  area.ondragover = (e) => e.preventDefault();
  area.ondrop = async (e) => {
    e.preventDefault();
    const f = e.dataTransfer?.files[0];
    if (!f) return;
    const r = area.getBoundingClientRect(),
      point = table.toWorld({ x: e.clientX - r.left, y: e.clientY - r.top });
    try {
      editor(undefined, await readImage(f), point);
    } catch {
      notify("Drop a PNG, WebP or JPEG portrait.");
    }
  };
  table.onChange = commit;
  table.onSelect = render;
  table.edit = editor;
  table.onZoom = () => {
    $("percent").textContent = Math.round(table.zoom * 100) + "%";
  };
  new Phaser.Game({
    type: Phaser.CANVAS,
    parent: "surface",
    scene: table,
    scale: { mode: Phaser.Scale.RESIZE },
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false },
    banner: false,
  });
  render();
  persist();
  document.fonts.ready.then(() => table.invalidate());
}
start();
