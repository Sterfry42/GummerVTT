import {
  actionButton,
  contextMenu,
  resolve,
  shortcut,
  dismiss,
  type Action,
} from "./commands";
import { slots } from "./packages/pc";
import { face } from "./identity";
import { prefs, people } from "./players";
import { placements } from "./placement";
import { localArt } from "./localArt";
import { installActions } from "./actionUI";
import { shift } from "./modifiers";
import { writeSheet } from "./sections";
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
window.addEventListener("entry-removed", (event) => {
  const undo = (event as CustomEvent<() => boolean>).detail;
  notify("Entry removed. Original kept. ");
  const button = document.createElement("button");
  button.textContent = "Undo";
  button.onclick = () =>
    notify(
      undo()
        ? "Entry restored"
        : "Collection changed. Check the current entries.",
    );
  output.append(button);
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    output.hidden = true;
    output.replaceChildren();
  }, 7000);
});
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
  const historyKey = (ws.scope ?? "") + ":" + id;
  const key = historyKey + (inline ? ":inline" : ":full");
  const table = new Table();
  table.board = board;
  table.warn = notify;
  table.canMove = (t) =>
    ws.referee ||
    (!ws.preview && !!(t as Token & { movable?: boolean }).movable);
  function resolveArt(t: Token) {
    const linked = ws.pages.get(t.target?.objectId ?? "");
    return linked && sheetFor(ws, linked.typeId)?.document
      ? artwork(ws, linked) || localArt(linked.semanticKey, true) || t.art
      : t.art;
  }
  table.resolveArt = resolveArt;
  table.preview = (token, point) => ws.remote?.previewMove?.(id, token, point);
  const receive = (event: Event) => {
    const g = (event as CustomEvent).detail;
    table.receive(g.source, g.board === id ? g.token : undefined, {
      x: g.x,
      y: g.y,
    });
  };
  window.addEventListener("movement-preview", receive);
  const cancel = () => {
    table.space = false;
    table.cancel();
  };
  window.addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", cancel);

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
    table.focusTokens([t]);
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
  if (!histories.has(historyKey))
    histories.set(historyKey, { undo: [], redo: [] });
  const { undo, redo } = histories.get(historyKey)!;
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
    dismiss();
    table.resetPreviews();
    board.data = structuredClone(ws.boards.get(id)!);
    library?.sync(true);
    for (const key of table.targets)
      if (!board.find(key)) table.targets.delete(key);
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
  type GroupMove = {
    from: { id: string; x: number; y: number }[];
    dx: number;
    dy: number;
  };
  const moves: GroupMove[] = [],
    reversed: GroupMove[] = [];
  function playerTravel(from: GroupMove[], to: GroupMove[]) {
    const op = from.at(-1);
    if (!op || !ws.remote?.moveGroup) return;
    const prior = op.from.map(({ id, x, y }) => ({
      id,
      x: x + op.dx,
      y: y + op.dy,
    }));
    if (
      !prior.every((p) => {
        const t = board.find(p.id);
        return t && table.canMove(t) && t.x === p.x && t.y === p.y;
      })
    ) {
      notify("Tokens have moved since that edit.");
      return;
    }
    if (ws.remote.moveGroup(id, prior, -op.dx, -op.dy)) {
      from.pop();
      to.push({ from: prior, dx: -op.dx, dy: -op.dy });
    }
  }
  function commit() {
    if (!ws.referee && ws.remote) {
      if (table.selection.size > 1 && ws.remote.moveGroup) {
        const from = last.tokens
          .filter((t) => table.selection.has(t.id))
          .map(({ id, x, y }) => ({ id, x, y }));
        const anchor = from[0],
          now = board.find(anchor.id)!;
        const dx = now.x - anchor.x,
          dy = now.y - anchor.y;
        if (ws.remote.moveGroup(id, from, dx, dy)) {
          moves.push({ from, dx, dy });
          if (moves.length > 50) moves.shift();
          reversed.length = 0;
        }
        sync();
        return;
      }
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
  const placement = library
    ? placements(ws, shell, table, library.add)
    : undefined;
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
  if (!inline) {
    if (ws.referee) {
      hud.classList.add("gmHud");
      shell.querySelector(".playfield")!.append(hud);
    } else host.after(hud);
  }
  let collapsed = localStorage.getItem("gummer.hud") === "compact";
  function actorHud() {
    if (inline) return;
    hud.replaceChildren();
    if (prefs.presence && people.length) {
      const strip = document.createElement("span");
      strip.className = "presenceStrip";
      strip.ariaLabel = "Connected players";
      for (const player of people)
        strip.append(
          face(ws, {
            player,
            title:
              (player.display || player.name) +
              " · @" +
              player.name +
              " online",
          }),
        );
      hud.append(strip);
    }
    const context = play?.actor();
    const token = context?.token;
    controlled = token?.id ?? "";
    const actor = ws.pages.get(context?.actor.id ?? "");
    if (!actor || !ws.editable(actor)) return;
    const spec = sheetFor(ws, actor.typeId);
    if (!spec) return;
    const data = token?.instance ?? readSheet(ws, actor);
    function sheet() {
      if (spec?.open && !token?.instance) spec.open(ws, actor!, render);
      else library?.inspect(actor!, token);
    }
    hud.append(
      face(ws, { page: actor, action: sheet, title: "Open " + actor.title }),
    );
    add(collapsed ? "Expand" : "Collapse", () => {
      collapsed = !collapsed;
      localStorage.setItem("gummer.hud", collapsed ? "compact" : "full");
      actorHud();
    });
    const action = play?.menu().find((a) => a.label === "Actions");
    if (action) add(action.label, action.run);
    if (token && !ws.referee)
      for (const a of turns?.actions(token) ?? [])
        if (a.visible?.()) add(a.label, a.run);
    if (collapsed) return;
    const identity = document.createElement("b");
    identity.textContent = token?.instance ? token.name : actor.title;
    hud.append(identity);
    const [hp, max] = spec.health?.map((k) => data.properties[k]) ?? [];
    const ac = data.properties["standard.ac"];
    if (typeof hp === "number") hud.append(hp + "/" + (max ?? "–") + " HP");
    if (typeof ac === "number") hud.append(" · AC " + ac);
    function add(label: string, fn: () => void) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = fn;
      hud.append(b);
    }
    if (data.properties["five.slots"] && ws.enabled("five.revised")) {
      const counts = slots({ ...actor, properties: data.properties }).counts;
      const total = counts.reduce((n, p) => n + p[1], 0);
      if (total)
        hud.append(
          " · Slots " + counts.reduce((n, p) => n + p[0], 0) + "/" + total,
        );
    }
    const temp = data.properties["standard.temp"];
    if (typeof temp === "number" && temp > 0)
      hud.append(" · +" + temp + " temporary HP");
    for (const value of [
      data.properties["standard.conditions"],
      token?.properties?.status,
      data.properties["five.resources"],
    ]) {
      if (typeof value === "string" && value.trim()) {
        const chip = document.createElement("span");
        chip.className = "hudChip";
        chip.textContent = chip.title = value;
        hud.append(chip);
      }
    }
    if (table.targets.size)
      add("Targets · " + table.targets.size, () => {
        table.targets.clear();
        render();
      });
    add("Sheet", sheet);
    if (token) add("Locate", () => locate(token));
    if (!ws.preview)
      add("Roll", () =>
        diceTray(undefined, {
          id: actor.id,
          title: token?.name ?? actor.title,
          token: token?.id,
          board: id,
        }),
      );
    if (!ws.referee && ws.remote?.choose && !ws.preview)
      add("Switch", ws.remote.choose);
  }
  window.addEventListener("players-update", actorHud);
  window.addEventListener("property-update", render);
  const turns = inline
    ? undefined
    : tracker(library!.panels, ws, table, locate, notify, render);
  const play = inline
    ? undefined
    : installActions(ws, {
        table,
        shell,
        combat: () => turns?.get(),
        commit,
        render,
      });
  let controlled = "";
  table.owns = (t) => controlled === t.id;
  function groupActions(): Action[] {
    const group = table.group,
      gm = () => ws.referee,
      ids = group.map((t) => t.id);
    const combat = turns?.get();
    function affect(condition: boolean) {
      const value = prompt(
        condition ? "Condition to add" : "Damage (negative heals)",
      );
      if (
        !value?.trim() ||
        (!condition && !Number.isSafeInteger(Number(value)))
      )
        return;
      const changed = new Set<string>();
      for (const t of group) {
        const p = ws.pages.get(t.target?.objectId ?? "");
        const key = t.instance?.id ?? p?.id;
        if (!p || !key || changed.has(key)) {
          if (!p && condition) (t.properties ??= {}).status = value;
          continue;
        }
        changed.add(key);
        const data = t.instance
          ? { ...p, properties: t.instance.properties }
          : readSheet(ws, p);
        const spec = sheetFor(ws, p.typeId);
        if (condition) {
          const k = "standard.conditions";
          if (!(k in data.properties)) {
            (t.properties ??= {}).status = value;
            continue;
          }
          data.properties[k] = [
            ...new Set([
              ...String(data.properties[k] || "").split(/, */),
              value.trim(),
            ]),
          ]
            .filter(Boolean)
            .join(", ");
        } else if (spec?.health) {
          const [hp, max] = spec.health;
          if (typeof data.properties[hp] !== "number") continue;
          if (spec.adjustHealth) spec.adjustHealth(data, -Number(value));
          else
            data.properties[hp] = Math.max(
              0,
              Math.min(
                Number(data.properties[max] ?? Infinity),
                Number(data.properties[hp]) - Number(value),
              ),
            );
        } else continue;
        if (!t.instance) {
          writeSheet(ws, p, data);
          ws.commit(p);
        }
      }
      commit();
    }
    return resolve(ws, { kind: "board", page }, [
      {
        label: "Focus selection",
        primary: true,
        shortcut: "G",
        run: () => table.focusTokens(group),
      },
      {
        label: "Add to combat",
        visible: () =>
          gm() &&
          !!turns &&
          ids.some((k) => !combat?.participants.some((p) => p.id === k)),
        primary: true,
        run: () => turns?.group(true),
      },
      {
        label: "Remove from combat",
        visible: () =>
          gm() && !!combat?.participants.some((p) => ids.includes(p.id)),
        run: () => turns?.group(false),
      },
      { label: "Apply damage", visible: gm, run: () => affect(false) },
      { label: "Add condition", visible: gm, run: () => affect(true) },
      ...[true, false].map((hidden) => ({
        label: hidden ? "Hide selection" : "Reveal selection",
        visible: gm,
        run: () => {
          for (const t of group) t.hidden = hidden;
          commit();
        },
      })),
      {
        label: "Duplicate selection",
        visible: gm,
        shortcut: "Mod+D",
        run: () => {
          const step = board.data.grid.step;
          table.selection = new Set(
            group.map((t) => {
              const copy = board.add(t, t);
              copy.x = t.x + step;
              copy.y = t.y + step;
              return copy.id;
            }),
          );
          commit();
        },
      },
      {
        label: "Delete selection",
        visible: gm,
        shortcut: "Delete",
        run: () => {
          if (confirm("Delete " + ids.length + " tokens?")) {
            ids.forEach((k) => board.remove(k));
            table.selected = "";
            commit();
          }
        },
      },
    ]);
  }
  function tokenActions(t: Token) {
    if (table.selection.size > 1 && table.selection.has(t.id))
      return groupActions();
    const linked = ws.pages.get(t.target?.objectId ?? "");
    const spec = linked && sheetFor(ws, linked.typeId);
    const gm = () => ws.referee;
    const targeted = table.targets.has(t.id);
    return resolve(ws, { kind: "token", token: t, page: linked }, [
      ...(play?.menu(t) ?? []),
      {
        label: spec ? "Sheet" : "Edit",
        visible: () => !!spec || gm(),
        primary: true,
        shortcut: "Enter",
        run: () => inspect(t),
      },
      {
        label: targeted ? "Untarget" : "Target",
        primary: true,
        shortcut: "R",
        run: () => {
          if (targeted) table.targets.delete(t.id);
          else table.targets.add(t.id);
          notify(
            (targeted ? "Removed " : "Targeted ") +
              t.name +
              " · " +
              table.targets.size +
              " selected",
          );
          render();
        },
      },
      {
        label: "Inspect",
        visible: () => !!library,
        primary: true,
        run: () => {
          library?.selection(t, tokenActions(t), resource(t));
          library?.panels.controls.get("inspector")!(true);
        },
      },
      ...(turns?.actions(t) ?? []),
      {
        label: "Set allegiance",
        visible: gm,
        run: () => {
          modal(
            "Token allegiance",
            '<label>Side<select id="side"><option value="">Automatic</option><option value="party">Party</option><option value="hostile">Hostile</option><option value="neutral">Neutral</option></select></label><button class="accent">Save</button>',
            () => {
              const side = document.getElementById("side") as HTMLSelectElement;
              if (side.value) (t.properties ??= {}).side = side.value;
              else if (t.properties) delete t.properties.side;
              dialog.close();
              commit();
            },
          );
          (document.getElementById("side") as HTMLSelectElement).value = String(
            t.properties?.side ?? "",
          );
        },
      },
      { label: "Locate", shortcut: "G", run: () => locate(t) },
      {
        label: "Roll dice",
        visible: () => ws.referee && !!spec,
        run: () =>
          diceTray(
            undefined,
            linked && { id: linked.id, title: t.name, token: t.id, board: id },
          ),
      },
      {
        label: "Character sheet",
        visible: () =>
          !!spec?.open && !t.instance && !!linked && ws.editable(linked),
        run: () => spec?.open?.(ws, linked!, render),
      },
      {
        label: "Open notes",
        visible: () => !!linked,
        run: () => open(linked!, "document"),
      },
      {
        label: "Flip",
        visible: () => table.canMove(t),
        shortcut: "F",
        run: () => flip(t),
      },
      {
        label: t.hidden ? "Reveal" : "Hide",
        visible: gm,
        run: () => {
          t.hidden = !t.hidden;
          commit();
        },
      },
      {
        label: "Assign control",
        visible: () => gm() && !!ws.remote,
        run: () => ws.remote!.control(id, t.id),
      },
      {
        label: "Placement settings",
        visible: () => gm() && !!spec,
        run: () => editor(t),
      },
      {
        label: t.instance
          ? "Promote"
          : linked
            ? "Convert note"
            : "Create character",
        visible: () =>
          gm() &&
          !!library &&
          !!(t.instance || !linked || linked.typeId === "core.page"),
        run: () => library!.convert(t),
      },
      {
        label: "Assign entity",
        visible: () => gm() && !!library && !linked,
        run: () => library!.assign(t),
      },
      {
        label: "Duplicate",
        visible: gm,
        shortcut: "Mod+D",
        run: () => duplicate(t),
      },
      {
        label: "Delete",
        visible: gm,
        shortcut: "Delete",
        run: () => remove(t),
      },
    ]);
  }
  function resource(t: Token) {
    const linked = ws.pages.get(t.target?.objectId ?? "");
    if (
      !library ||
      !linked ||
      !ws.editable(linked) ||
      (t.instance && !ws.referee)
    )
      return;
    const pair = sheetFor(ws, linked.typeId)?.health;
    if (!pair) return;
    const data = t.instance ?? readSheet(ws, linked);
    const hp = data.properties[pair[0]];
    if (typeof hp !== "number") return;
    const row = document.createElement("div");
    row.className = "entityLine vitals";
    actionButton(row, {
      label: "−",
      run: () => library.quick(t, -1),
    }).ariaLabel = "Lose health";
    const field = document.createElement("input");
    field.ariaLabel = "Health for " + t.name;
    field.value = String(hp);
    field.title = "Enter health or an adjustment such as +5 or -3";
    field.onfocus = () => field.select();
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
      if (e.key === "Escape") {
        field.value = String(hp);
        field.blur();
        shell.focus();
      }
    };
    field.onchange = () => {
      const text = field.value.trim();
      if (!/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
        field.value = String(hp);
        notify("Enter a number, +5 or -3");
        return;
      }
      if (!disposed && board.find(t.id) === t) {
        library.quick(t, Number(text), !/^[+-]/.test(text));
        if (document.activeElement === document.body)
          shell.focus({ preventScroll: true });
      }
    };
    row.append(field, "HP");
    actionButton(row, {
      label: "+",
      run: () => library.quick(t, 1),
    }).ariaLabel = "Gain health";
    return row;
  }
  function boardActions(point = table.center) {
    return resolve(ws, { kind: "board", page }, [
      {
        label: "Place on Board",
        visible: () => !!placement && ws.referee && !ws.preview,
        run: () => placement?.choose(),
      },
      {
        label: "New marker",
        visible: () => ws.referee && !inline,
        run: () => editor(undefined, "", point),
      },
      {
        label: "Scene settings",
        visible: () => ws.referee,
        run: () => $("sceneSettings").click(),
      },
      { label: "Recenter board", shortcut: "Shift+F", run: () => table.fit() },
      {
        label: "Entity Browser",
        visible: () => !!library,
        shortcut: "T",
        run: () => library?.show(true),
      },
      { label: "Measure", shortcut: "M", run: () => select("measure") },
      { label: "Pan", shortcut: "H", run: () => select("hand") },
      { label: "Select", shortcut: "V", run: () => select("select") },
      {
        label: "Toggle snapping",
        visible: () => ws.referee,
        shortcut: "S",
        run: () => $("snap").click(),
      },
      {
        label: "Clear targets",
        visible: () => !!table.targets.size,
        run: () => {
          table.targets.clear();
          render();
        },
      },
      {
        label: "Scene notes",
        visible: () => !page.boardOnly,
        run: () => open(page, "document"),
      },
    ]);
  }
  table.onContext = (e, p, t) => {
    contextMenu(e, t ? tokenActions(t) : boardActions(p));
  };
  shell.addEventListener("get-commands", (e) => {
    const t = board.find(table.selected);
    (e as CustomEvent<Action[]>).detail.push(
      ...boardActions(),
      ...(play?.commands() ?? []),
      ...(t ? tokenActions(t) : []),
    );
  });
  function render() {
    for (const k of table.selection)
      if (!board.find(k)) table.selection.delete(k);
    turns?.draw();
    actorHud();
    library?.sync();
    const b = board.data;
    actions.replaceChildren();
    const selected = board.find(table.selected);
    const available = selected ? tokenActions(selected) : [];
    if (selected && table.tool === "select") {
      const name = document.createElement("b");
      name.textContent =
        table.selection.size > 1
          ? table.selection.size + " selected"
          : selected.name;
      actions.append(
        face(ws, {
          token: selected,
          action: () => inspect(selected),
          title: "Inspect " + selected.name,
        }),
        name,
      );
      for (const a of available.filter((a) => a.primary)) {
        const button = actionButton(actions, a);
        if (a.shortcut === "R") {
          button.ariaPressed = String(table.targets.has(selected.id));
          button.title =
            [...table.targets].map((id) => board.find(id)?.name).join(", ") ||
            "Target " + selected.name;
        }
      }
      const hp = table.selection.size === 1 && resource(selected);
      if (hp) actions.append(hp);
      const more = actionButton(actions, { label: "⋯", run: () => {} });
      more.ariaLabel = "More token actions";
      more.onclick = (e) => contextMenu(e, available);
      actionButton(actions, {
        label: "×",
        run: () => {
          table.selected = "";
          render();
          shell.focus();
        },
      }).ariaLabel = "Deselect token";
    }
    library?.selection(
      selected,
      available,
      selected && table.selection.size === 1 ? resource(selected) : undefined,
    );
    $("name").textContent = page.title;

    if (!ws.referee) {
      const hideHistory = !moves.length && !reversed.length;
      input("undo").hidden = input("redo").hidden = hideHistory;
    }
    input("undo").disabled = !(ws.referee ? undo : moves).length;
    input("redo").disabled = !(ws.referee ? redo : reversed).length;
    $("count").textContent = String(b.tokens.length);
    $("snap").classList.toggle("active", b.grid.snap);
    $("snap").setAttribute("aria-pressed", String(b.grid.snap));
    $("items").replaceChildren();
    if (!b.tokens.length)
      $("items").textContent = ws.referee
        ? "Add a marker or drag a character here from the Entity Browser."
        : "No visible tokens on this scene.";
    for (const t of b.tokens) {
      const row = document.createElement("div");
      row.className = "token" + (table.selection.has(t.id) ? " selected" : "");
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
      row.oncontextmenu = (e) => {
        contextMenu(e, tokenActions(t));
      };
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
  click("undo", () =>
    ws.referee ? travel(undo, redo) : playerTravel(moves, reversed),
  );
  click("redo", () =>
    ws.referee ? travel(redo, undo) : playerTravel(reversed, moves),
  );

  click("add", () => editor());
  if (inline) $("add").remove();

  click("snap", () => {
    board.data.grid.snap = !board.data.grid.snap;
    commit();
    notify(board.data.grid.snap ? "Snap enabled" : "Free movement");
  });
  const aside = $("items").closest("aside")!;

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
      "<label>Cycle tokens<b>[ / ]</b></label><label>Move token<b>Drag or arrows</b></label><label>Edit / deselect<b>Enter / Esc</b></label><label>Pan without selection<b>Arrows</b></label><label>Zoom<b>+ / −</b></label><label>Open sheet<b>Double-click or Enter</b></label><label>Edit token<b>Selection or Scene Contents</b></label><label>Pan<b>Right / middle drag or Space + drag</b></label><label>Select group<b>Drag empty space · Shift adds</b></label><label>Focus selection<b>G · Shift + G keeps zoom</b></label><label>Attack in combat<b>Drag onto enemy · Shift moves</b></label><label>Place again<b>Shift + click</b></label><label>Configure rolls<b>Hold Shift</b></label><label>Zoom<b>Scroll or pinch</b></label><label>Select / Pan / Measure<b>V / H / M</b></label><label>Entity Browser<b>T</b></label><label>Duplicate<b>Ctrl / ⌘ D</b></label><label>Delete selected<b>Delete</b></label><label>Toggle snap<b>S</b></label><label>Ignore snap<b>Alt + drag</b></label><label>Flip token<b>F</b></label><label>Target / untarget<b>R</b></label><label>Context menu<b>Shift + F10</b></label><label>Back / forward<b>Alt + ← / →</b></label><label>Cancel movement<b>Esc</b></label><label>Rings<b>White selected · Pink target · Gold turn · Mint owned</b></label><label>Recenter<b>Shift + F</b></label><label>Board files<b>Scene menu & settings</b></label>",
    ),
  );
  const tools = shell.querySelectorAll<HTMLButtonElement>("[data-tool]");
  function select(tool: Tool) {
    if (table.tool !== tool) {
      table.cancel();
      table.stopAim();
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
      if ((e.target as Element).closest("canvas"))
        shell.focus({ preventScroll: true });
    },
    true,
  );
  shell.oncontextmenu = (e) => {
    if (e.target === shell) {
      const t = board.find(table.selected);
      contextMenu(e, t ? tokenActions(t) : boardActions());
    }
  };
  const holdSpace = (e: KeyboardEvent) => {
    if (
      !inline &&
      e.code === "Space" &&
      e.target === document.body &&
      !e.defaultPrevented &&
      !document.querySelector("dialog[open]")
    ) {
      table.space = true;
      e.preventDefault();
    }
  };
  window.addEventListener("keydown", holdSpace);
  const release = (e: KeyboardEvent) => {
    if (e.code === "Space") table.space = false;
  };
  window.addEventListener("keyup", release);
  shell.onkeydown = (e) => {
    if (
      e.defaultPrevented ||
      (e.target as Element).closest(
        ".entityDrawer,.sheet,.turnTracker,input,select,textarea,[contenteditable=true]",
      )
    )
      return;
    e.stopPropagation();
    if (e.target === shell && e.code === "Space") {
      table.space = true;
      e.preventDefault();
      return;
    }
    if (dialog.open || e.altKey || (e.repeat && !e.key.startsWith("Arrow")))
      return;
    const key = e.key === "{" ? "[" : e.key === "}" ? "]" : e.key.toLowerCase(),
      t = board.find(table.selected);
    if (e.key === "Escape" && table.interacting) {
      table.cancel();
      table.stopAim();
      return;
    }
    if (e.target === shell) {
      if (key === "g" && t) {
        e.preventDefault();
        table.focusTokens(table.group, e.shiftKey);
        return;
      }
      if (key === "a" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        table.selection = new Set(board.data.tokens.map((t) => t.id));
        render();
        return;
      }
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        e.preventDefault();
        shell.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
        return;
      }
      if (shortcut(e, [...boardActions(), ...(t ? tokenActions(t) : [])]))
        return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === "z") {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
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
        const next =
          tokens[
            (start + (key === "]" ? 1 : -1) + tokens.length) % tokens.length
          ];
        if (e.shiftKey) table.selection.add(next.id);
        else table.selected = next.id;
        locate(next);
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
          if (table.selection.size > 1) {
            table.moveGroup(grid.step * dx, grid.step * dy);
            return;
          }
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
  };
  const area = $("surface");
  shell.addEventListener("focusin", (e) => {
    if ((e.target as Element).closest(".entityDrawer,input,textarea,select"))
      table.cancel();
  });
  area.ondragover = (e) => {
    if (
      !ws.referee ||
      !e.dataTransfer?.types.some(
        (t) => t === "Files" || (!inline && t === entityDrag),
      )
    )
      return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    area.classList.add("receiving");
  };
  area.ondragleave = () => area.classList.remove("receiving");
  area.ondrop = async (e) => {
    area.classList.remove("receiving");
    e.preventDefault();
    if (!ws.referee) return;
    const f = e.dataTransfer?.files[0];
    const r = area.getBoundingClientRect(),
      point = table.toWorld({ x: e.clientX - r.left, y: e.clientY - r.top });
    const key = e.dataTransfer?.getData(entityDrag) ?? "";
    if (key && placement?.drop(key, point)) return;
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
    scale: {
      mode: Phaser.Scale.NONE,
      width: Math.max(1, area.clientWidth),
      height: Math.max(1, area.clientHeight),
    },
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false },
    banner: false,
  });
  render();

  const observer = new ResizeObserver(() => {
    if (disposed || !game.isBooted || !area.clientWidth || !area.clientHeight)
      return;
    if (
      game.scale.width !== area.clientWidth ||
      game.scale.height !== area.clientHeight
    ) {
      table.cancel();
      game.scale.resize(area.clientWidth, area.clientHeight);
      table.invalidate();
    }
  });
  observer.observe(area);
  table.ready = () => {
    const initial = { ...table.center, zoom: table.zoom };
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
          if (
            !disposed &&
            table.zoom === initial.zoom &&
            table.center.x === initial.x &&
            table.center.y === initial.y
          )
            table.fit();
        })
        .catch(() => {});
  };
  document.fonts.ready.then(() => table.invalidate());
  requestAnimationFrame(() => {
    if (!disposed) {
      icons(shell);
      if (
        !inline &&
        !dialog.open &&
        (document.activeElement === document.body ||
          document.activeElement?.id === "playMode")
      )
        shell.focus({ preventScroll: true });
    }
  });
  return () => {
    toolsByScene.set(key, { tool: table.tool, selected: table.selected });
    window.removeEventListener("art-change", render);
    window.removeEventListener("players-update", actorHud);
    window.removeEventListener("keyup", release);
    window.removeEventListener("keydown", holdSpace);
    table.stopAim();
    table.cancel();
    hud.remove();
    window.removeEventListener("property-update", render);
    play?.dispose();
    turns?.dispose();
    table.cancel();
    window.removeEventListener("movement-preview", receive);
    window.removeEventListener("blur", cancel);
    document.removeEventListener("visibilitychange", cancel);
    disposed = true;
    if (game.canvas && table.scene?.isActive())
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
