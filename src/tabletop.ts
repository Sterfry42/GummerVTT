import { editArtwork } from "./artworkUI";
import { layerTools } from "./layerUI";
import "./playtest.css";
import { giveActions } from "./entryUI";
import { healthEditor } from "./health";
import {
  actionButton,
  contextMenu,
  resolve,
  shortcut,
  dismiss,
  type Action,
} from "./commands";
import { ask, confirmAction } from "./popup";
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
import { sheetFor, bind } from "./entities";
import { copyPlacement, pastePlacement } from "./sceneObjects";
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
  Pencil,
  BrickWall,
  EyeOff,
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
      Pencil,
      BrickWall,
      EyeOff,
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
    const linked = ws.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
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
      " board. Use brackets to select a token, arrows to move, Enter to open the sheet, Escape to deselect.",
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
    window.dispatchEvent(new CustomEvent("scene-objects", { detail: id }));
    for (const other of listeners.get(id) ?? []) if (other !== sync) other();
  }
  function sync() {
    if (disposed || !ws.boards.has(id)) return;
    undo.length = redo.length = 0;
    dismiss();
    table.resetPreviews();
    board.data = structuredClone(ws.boards.get(id)!);
    table.layers?.controls();
    library?.sync(true);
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
  shell.addEventListener("open-token", (e) => {
    const t = board.find((e as CustomEvent<string>).detail);
    if (t) inspect(t);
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
      if (
        (ws.list.includes(target) || ws.owner(target.id)) &&
        sheetFor(ws, target.typeId)
      ) {
        library.sync();
        const owner = ws.owner(target.id);
        library.inspect(
          target,
          owner?.token?.instance?.id === target.id
            ? board.find(owner.token.id)
            : undefined,
        );
      }
    });
  const placement = library
    ? placements(ws, shell, table, library.add)
    : undefined;
  function inspect(t: Token) {
    if (!ws.referee && !ws.pages.has(t.target?.objectId ?? "")) return;
    const linked = ws.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    if (linked && sheetFor(ws, linked.typeId)) {
      if (library) library.inspect(linked, t);
      else {
        // Embedded boards share the same full sheet service as Tabletop.
        open(page, "board");
        if (ws.active?.id === page.id)
          document
            .querySelector("#content.full .tabletop:not(.inline)")
            ?.dispatchEvent(new CustomEvent("open-token", { detail: t.id }));
      }
    } else if (ws.referee) editor(t);
    else if (linked) open(linked, "document");
  }
  const presence = document.createElement("div");
  presence.className = "presenceStrip";
  presence.ariaLabel = "Connected players";
  const mySheet = document.createElement("div");
  mySheet.className = "myCharacter";
  if (!inline) $("undo").before(presence, mySheet);
  function players() {
    if (inline) return;
    presence.replaceChildren();
    if (prefs.presence)
      for (const player of people)
        presence.append(
          face(ws, {
            player,
            title:
              (player.display || player.name) +
              " · @" +
              player.name +
              " online",
          }),
        );
    mySheet.replaceChildren();
    if (ws.referee) return;
    const pc = ws.pages.get(ws.activePC ?? "");
    if (pc && sheetFor(ws, pc.typeId)) {
      const portrait = face(ws, {
        page: pc,
        action: () => library?.inspect(pc),
        title: "Open sheet · " + pc.title,
      });
      mySheet.append(portrait);
      portrait.oncontextmenu = (e) =>
        contextMenu(e, [
          {
            id: "character.open",
            label: "Open sheet",
            run: () => library?.inspect(pc),
          },
          ...switchCharacter(),
        ]);
    } else for (const a of switchCharacter()) actionButton(mySheet, a);
  }
  function switchCharacter(): Action[] {
    return !ws.referee && !ws.preview && ws.remote?.choose
      ? [
          {
            id: "character.switch",
            label: "Switch character",
            run: ws.remote.choose,
          },
        ]
      : [];
  }
  window.addEventListener("players-update", players);
  window.addEventListener("property-update", render);
  const turns = inline
    ? undefined
    : tracker(library!.panels, ws, board, table, locate, notify, render);
  const play = inline
    ? undefined
    : installActions(ws, {
        table,
        shell,
        combat: () => turns?.get(),
        commit,
        render,
      });
  if (play && ws.referee && !ws.preview) table.actAs = (t) => play.actAs(t);
  function interaction(subject?: Token) {
    const active = play?.actor();
    const selection = table.group;
    return {
      selection,
      actor: active?.actor,
      actingToken: active?.token,
      recipients:
        subject && subject.id !== active?.token?.id
          ? [subject]
          : selection.filter((t) => t.id !== active?.token?.id),
      event: turns?.get(),
    };
  }
  function groupActions(): Action[] {
    const group = table.group,
      gm = () => ws.referee,
      ids = group.map((t) => t.id);
    const combat = turns?.get();
    async function affect(condition: boolean) {
      const value = await ask(
        condition ? "Condition to add" : "Damage (negative heals)",
        "",
        condition ? "text" : "number",
      );
      if (
        disposed ||
        !ws.referee ||
        group.some((t) => board.find(t.id) !== t) ||
        !value?.trim() ||
        (!condition && !Number.isSafeInteger(Number(value)))
      )
        return;
      const changed = new Set<string>();
      for (const t of group) {
        const p = ws.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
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
    return resolve(ws, { kind: "board", page, ...interaction() }, [
      {
        id: "selection.focus",
        label: "Focus selection",
        primary: true,
        shortcut: "G",
        run: () => table.focusTokens(group),
      },
      {
        id: "selection.join",
        label: "Add to combat",
        visible: () =>
          gm() &&
          !!turns &&
          ids.some((k) => !combat?.participants.some((p) => p.id === k)),
        primary: true,
        run: () => turns?.group(true),
      },
      {
        id: "selection.leave",
        label: "Remove from combat",
        visible: () =>
          gm() && !!combat?.participants.some((p) => ids.includes(p.id)),
        run: () => turns?.group(false),
      },
      {
        id: "selection.damage",
        label: "Apply damage",
        visible: gm,
        run: () => affect(false),
      },
      {
        id: "selection.condition",
        label: "Add condition",
        visible: gm,
        run: () => affect(true),
      },
      ...[true, false].map((hidden) => ({
        id: hidden ? "selection.hide" : "selection.reveal",
        label: hidden ? "Hide selection" : "Reveal selection",
        visible: gm,
        run: () => {
          for (const t of group) t.hidden = hidden;
          commit();
        },
      })),
      {
        id: "selection.duplicate",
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
        id: "selection.remove",
        label: "Delete selection",
        visible: gm,
        shortcut: "Delete",
        destructive: true,
        run: async () => {
          if (
            (await confirmAction(
              "Delete " +
                ids.length +
                " tokens and their encounter state? Linked pages will remain.",
            )) &&
            !disposed &&
            ws.referee &&
            group.every((t) => board.find(t.id) === t)
          ) {
            ids.forEach((k) => board.remove(k));
            table.selected = "";
            commit();
          }
        },
      },
    ]).map((a) => ({
      rank: 1,
      contextLabel: group.length + " selected",
      ...a,
    }));
  }
  function tokenActions(t: Token, direct = false) {
    if (!direct && table.selection.size > 1 && table.selection.has(t.id))
      return groupActions();
    const linked = ws.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    const spec = linked && sheetFor(ws, linked.typeId);
    const acting = play?.actor();
    const source = ws.pages.get(acting?.actor.id ?? "");
    const transfers = giveActions(
      ws,
      source,
      linked,
      () =>
        !disposed &&
        board.find(t.id) === t &&
        (t.instance?.id ?? t.target?.objectId) === linked?.id &&
        play?.actor()?.actor.id === source?.id &&
        play?.actor()?.token?.id === acting?.token?.id,
      () => {
        if (t.instance || acting?.token?.instance) sync();
        else render();
      },
    );
    const gm = () => ws.referee;
    return resolve(
      ws,
      { kind: "token", token: t, page: linked, ...interaction(t) },
      [
        ...(play?.menu(t) ?? []),
        ...transfers,
        {
          id: "token.artwork",
          label: "Edit portrait & token",
          keywords: ["image", "upload", "artwork"],
          visible: () => !!linked && !!spec?.document && ws.editable(linked),
          run: () => linked && editArtwork(ws, linked, render),
        },
        {
          priority: 2,
          id: spec ? "token.openSheet" : "token.edit",
          label: spec ? "Open sheet" : "Edit token",
          visible: () => !!spec || gm(),
          primary: true,
          shortcut: "Enter",
          run: () => inspect(t),
        },
        {
          id: "token.inspect",
          label: "Inspect",
          visible: () => !!library,
          run: () => {
            table.selected = t.id;
            render();
            library?.panels.controls.get("inspector")!(true);
          },
        },
        ...(turns?.actions(t) ?? []),
        {
          id: "token.locate",
          label: "Locate",
          shortcut: "G",
          run: () => locate(t),
        },
        {
          id: "token.roll",
          label: "Roll dice",
          visible: () => ws.referee && !!spec,
          run: () =>
            diceTray(
              undefined,
              linked && {
                id: linked.id,
                title: t.name,
                token: t.id,
                board: id,
              },
            ),
        },
        {
          id: "token.notebook",
          label: "Open in Notebook",
          visible: () => !!linked,
          run: () => open(linked!, "document"),
        },
        {
          id: "token.flip",
          label: "Flip",
          visible: () => table.canMove(t),
          shortcut: "F",
          run: () => flip(t),
        },
        {
          id: t.hidden ? "token.reveal" : "token.hide",
          label: t.hidden ? "Reveal" : "Hide",
          visible: gm,
          run: () => {
            t.hidden = !t.hidden;
            commit();
          },
        },
        {
          id: "token.control",
          label: "Assign control",
          visible: () => gm() && !!ws.remote,
          run: () => ws.remote!.control(id, t.id),
        },
        {
          id: "token.edit",
          label: "Edit token",
          visible: () => gm() && !!spec,
          run: () => editor(t),
        },
        {
          id: "token.createPage",
          label: t.instance
            ? "Promote to page"
            : linked
              ? "Make character"
              : "Create character",
          visible: () =>
            gm() &&
            !!library &&
            !!(t.instance || !linked || linked.typeId === "core.page"),
          run: () => library!.convert(t),
        },
        {
          id: "token.link",
          label: "Link character",
          visible: () => gm() && !!library && !linked,
          run: () => library!.assign(t),
        },
        {
          id: "token.copy",
          label: "Copy token",
          visible: gm,
          shortcut: "Mod+C",
          run: () => copyPlacement(ws, t),
        },
        {
          id: "token.snapshot",
          label: "Convert to instance",
          visible: () => gm() && !!linked && !t.instance,
          run: () => {
            bind(ws, t, linked, "instance");
            commit();
          },
        },
        {
          id: "token.duplicate",
          label: "Duplicate",
          visible: gm,
          shortcut: "Mod+D",
          run: () => duplicate(t),
        },
        {
          id: "token.delete",
          label: "Delete",
          destructive: true,
          visible: gm,
          shortcut: "Delete",
          run: () => remove(t),
        },
      ],
    ).map((a) => ({ rank: 1, token: t, contextLabel: t.name, ...a }));
  }
  function resource(t: Token) {
    const linked = ws.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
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
    return healthEditor(
      t.name,
      hp,
      (amount, absolute) => {
        if (!disposed && board.find(t.id) === t) {
          library.quick(t, amount, absolute);
          if (document.activeElement === document.body)
            shell.focus({ preventScroll: true });
        }
      },
      notify,
      () => shell.focus(),
    );
  }
  function boardActions(point?: { x: number; y: number }) {
    return resolve(ws, { kind: "board", page, ...interaction() }, [
      {
        id: "board.paste",
        label: "Paste token",
        shortcut: "Mod+V",
        visible: () => !!pastePlacement(ws) && !ws.preview,
        run: () => {
          const clip = pastePlacement(ws);
          if (!clip) return;
          table.selected = board.add(point ?? table.center, clip).id;
          commit();
        },
      },
      {
        id: "board.place",
        label: point ? "Place here" : "Place on board",
        visible: () => !!placement && ws.referee && !ws.preview,
        run: () => placement?.choose(point),
      },
      {
        id: "board.marker",
        label: "New marker",
        visible: () => ws.referee && !inline,
        run: () => editor(undefined, "", point),
      },
      {
        id: "board.settings",
        label: "Scene settings",
        visible: () => ws.referee,
        run: () => $("sceneSettings").click(),
      },
      {
        id: "board.recenter",
        label: "Recenter board",
        shortcut: "Shift+F",
        run: () => table.fit(),
      },
      {
        id: "board.entities",
        label: "Entity Browser",
        visible: () => !!library,
        shortcut: "T",
        run: () => library?.show(true),
      },
      {
        id: "board.measure",
        label: "Measure",
        shortcut: "M",
        run: () => select("measure"),
      },
      {
        id: "board.pan",
        label: "Pan",
        shortcut: "H",
        run: () => select("hand"),
      },
      {
        id: "board.select",
        label: "Select",
        shortcut: "V",
        run: () => select("select"),
      },
      {
        id: "board.snap",
        label: "Toggle snapping",
        visible: () => ws.referee,
        shortcut: "S",
        run: () => $("snap").click(),
      },
      ...switchCharacter(),
      {
        id: "board.notes",
        label: "Scene notes",
        visible: () => !page.boardOnly,
        run: () => open(page, "document"),
      },
    ]).map((a) => ({ rank: 3, contextLabel: page.title, ...a }));
  }
  table.onContext = (e, p, t) => {
    contextMenu(e, t ? tokenActions(t, true) : boardActions(p));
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
    table.acting = play?.actor()?.token?.id ?? "";
    players();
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
          title: selected.name,
        }),
        name,
      );
      for (const a of available.filter((a) => a.primary)) {
        actionButton(actions, a);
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
      const focus = document.createElement("button");
      focus.title = "Locate " + t.name + " · Double-click to open";
      focus.ariaLabel = "Locate " + t.name;
      const title = document.createElement("b");
      title.textContent = (t.hidden ? "Hidden · " : "") + t.name;
      focus.append(face(ws, { token: t }), title);
      focus.onclick = () => {
        table.focusTokens([t]);
        announce(t);
      };
      focus.ondblclick = () => inspect(t);
      row.append(focus);
      const menu = (e: MouseEvent) => contextMenu(e, tokenActions(t, true));
      const more = actionButton(row, { label: "⋯", run: () => {} });
      more.ariaLabel = "Actions for " + t.name;
      more.onclick = menu;
      row.oncontextmenu = menu;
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
    table.selection.delete(t.id);
    commit();
  }
  function editor(t?: Token, art = "", point = { ...table.center }) {
    const draft = t
      ? { ...t }
      : new Board({ ...board.data, tokens: [...board.data.tokens] }).add(point);
    if (art) draft.art = art;
    modal(
      t ? "Edit token" : "New marker",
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
    const target = ws.pages.get(
      draft.instance?.id ?? draft.target?.objectId ?? "",
    );
    const linkedArt =
      target && sheetFor(ws, target.typeId)?.document ? target : undefined;
    if (linkedArt) {
      $("portrait").textContent = "Edit portrait & token";
      $("portrait").hidden = !ws.editable(linkedArt);
    } else if (draft.target) $("portrait").hidden = true;
    input("status").value = String(draft.properties?.status ?? "");
    input("title").value = draft.name;
    input("title").select();
    input("color").value = draft.color;
    input("size").value = String(draft.size);
    const preview = () =>
      avatar(
        $("preview"),
        linkedArt ? { ...draft, art: resolveArt(draft) } : draft,
      );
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
      linkedArt
        ? editArtwork(ws, linkedArt, () => {
            preview();
            render();
          })
        : pick(formats, async (f) => {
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
  table.layers = layerTools(table, ws, $("layerOptions"), commit, notify);
  const tools = shell.querySelectorAll<HTMLButtonElement>("[data-tool]");
  function select(tool: Tool) {
    if (table.tool !== tool) {
      table.cancel();
      table.stopAim();
      table.tool = tool;
      render();
    }
    table.layers?.controls(true);
    tools.forEach((el) => {
      if (["wall", "fog"].includes(el.dataset.tool!)) el.hidden = !ws.referee;
      el.classList.toggle("active", el.dataset.tool === tool);
      el.setAttribute("aria-pressed", String(el.dataset.tool === tool));
    });
  }
  tools.forEach(
    (el) =>
      (el.onclick = () => {
        select(el.dataset.tool as Tool);
        shell.focus({ preventScroll: true });
      }),
  );
  const previous = toolsByScene.get(key);
  table.selected = previous?.selected ?? "";
  select(
    ws.referee || !["wall", "fog"].includes(previous?.tool ?? "")
      ? (previous?.tool ?? "select")
      : "select",
  );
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") return;
    if (
      table.aim &&
      e.key === "Escape" &&
      !e.defaultPrevented &&
      (e.target === shell || (e.target as Element).closest(".aimStrip"))
    ) {
      e.preventDefault();
      e.stopPropagation();
      table.stopAim();
      return;
    }
    if (table.aim && e.target === shell && e.code !== "Space") {
      table.aim.keyboard?.(e);
      return;
    }
    if (e.target !== shell && (e.target as Element).closest(".entityDrawer"))
      return;
    if (
      e.defaultPrevented ||
      (e.target as HTMLElement).isContentEditable ||
      (e.target as Element).closest(
        ".entityDrawer,.sheet,.turnTracker,input,select,textarea",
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
    if (e.target === shell && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      if (key === "d") return select("draw");
      if (ws.referee && key === "w") return select("wall");
      if (ws.referee && key === "f" && !t) return select("fog");
      if (key === "escape" && !table.aim) {
        table.cancel();
        if (table.tool !== "select") return select("select");
      }
    }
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
  window.addEventListener("art-change", render);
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
    window.removeEventListener("players-update", players);
    window.removeEventListener("keyup", release);
    window.removeEventListener("keydown", holdSpace);
    table.stopAim();
    table.cancel();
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
  window.dispatchEvent(new CustomEvent("scene-objects", { detail: id }));
  for (const refresh of listeners.get(id) ?? []) refresh();
}

export function showShortcuts() {
  modal(
    "Help & shortcuts",
    "<label>Quick open<b>Ctrl / ⌘ P</b></label><label>Commands<b>Ctrl / ⌘ Shift P</b></label><label>Navigation<b>Ctrl / ⌘ B</b></label><label>Move panels<b>Drag tabs or right-click</b></label><label>Cycle tokens<b>[ / ]</b></label><label>Move token<b>Drag or arrows</b></label><label>Deselect<b>Esc</b></label><label>Pan without selection<b>Arrows</b></label><label>Zoom<b>+ / −</b></label><label>Open sheet<b>Double-click or Enter</b></label><label>Edit token<b>Selection or Scene Contents</b></label><label>Pan<b>Right / middle drag or Space + drag</b></label><label>Select group<b>Drag empty space · Shift adds</b></label><label>Focus selection<b>G · Shift + G keeps zoom</b></label><label>Attack in combat<b>Drag onto enemy · Shift moves</b></label><label>Place again<b>Shift + click</b></label><label>Configure rolls<b>Hold Shift</b></label><label>Zoom<b>Scroll or pinch</b></label><label>Select / Pan / Measure<b>V / H / M</b></label><label>Entity Browser<b>T</b></label><label>Duplicate<b>Ctrl / ⌘ D</b></label><label>Delete selected<b>Delete</b></label><label>Toggle snap<b>S</b></label><label>Draw / Walls / Fog<b>D / W / F (deselect first)</b></label><label>Invert snap<b>Shift + drag · Alt ignores snap</b></label><label>Flip token<b>F</b></label><label>Act as (GM)<b>Ctrl / ⌘ + click</b></label><label>Context menu<b>Shift + F10</b></label><label>Back / forward<b>Alt + ← / →</b></label><label>Cancel movement<b>Esc</b></label><label>Rings<b>White selected · Gold turn · Arrow above actor</b></label><label>Recenter<b>Shift + F</b></label><label>Board files<b>Scene menu & settings</b></label>",
  );
}
