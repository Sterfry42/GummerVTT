import { Board, type Token } from "./model";
import { bind, place, promote, sceneObjects, sheetFor } from "./entities";
import { actionButton, contextMenu, pickAction, type Action } from "./commands";
import { entryButton, editLocal } from "./entryUI";
import { definition, type Page } from "./packages/registry";
import { confirmAction } from "./popup";
import { syncBoard } from "./tabletop";
import type { Workspace } from "./storage";

let copied: { workspace: Workspace; scope?: string; token: Token } | undefined;
export function copyPlacement(w: Workspace, t: Token) {
  copied = { workspace: w, scope: w.scope, token: structuredClone(t) };
}
export function pastePlacement(w: Workspace) {
  if (copied?.workspace === w && copied.scope === w.scope && w.referee)
    return copied.token;
}

export function sceneObjectsUI(
  host: HTMLElement,
  w: Workspace,
  scene: Page,
  open: (page: Page) => void,
) {
  const id = scene.boardId!;
  const panel = document.createElement("details");
  panel.className = "collection";
  host.append(panel);
  const summary = document.createElement("summary"),
    body = document.createElement("div");
  panel.append(summary, body);
  function draw() {
    const data = w.boards.get(id);
    if (!data) return;
    const board = new Board(data),
      db = sceneObjects(board);
    summary.textContent = "Scene Objects (" + data.tokens.length + ")";
    body.replaceChildren();
    const editable = w.referee && w.editable(scene);
    function update(change: () => void) {
      if (!editable || w.boards.get(id) !== data || !w.editable(scene)) return;
      change();
      w.setBoard(board.data);
      w.commit();
      syncBoard(id);
      window.dispatchEvent(new Event("page-tree"));
    }
    if (editable) {
      actionButton(body, {
        label: "Place on board",
        run: () =>
          pickAction(
            "Place on board",
            w.list
              .filter((p) => !p.boardOnly && sheetFor(w, p.typeId)?.placeable)
              .flatMap((p) => {
                const kinds = ["link", "instance"] as const;
                const choices = kinds.map((kind) => ({
                  label:
                    p.title + (kind === "instance" ? " · Instance" : " · Link"),
                  run: () =>
                    update(() => place(w, board, p, { x: 0, y: 0 }, kind)),
                }));
                return sheetFor(w, p.typeId)?.reusable
                  ? choices.reverse()
                  : choices;
              }),
          ),
      });
      const clip = pastePlacement(w);
      if (clip)
        actionButton(body, {
          label: "Paste token",
          run: () => update(() => board.add(clip, clip)),
        });
    }
    const table = document.createElement("table");
    table.className = "records";
    body.append(table);
    const header = table.createTHead().insertRow();
    for (const label of [
      "Name",
      "Page type",
      ...db.localFields!.map((f) => f.name),
    ])
      header.insertCell().textContent = label;
    const rows = table.createTBody();
    for (const row of db.entries!) {
      const t = board.find(row.id)!,
        p = w.pages.get(row.source);
      const tr = rows.insertRow(),
        name = tr.insertCell();
      const kind = t.instance
        ? "Instance"
        : t.target
          ? "Link"
          : "Standalone token";
      if (p && !p.boardOnly) {
        const b = actionButton(name, {
          label: (t.instance ? "ⓘ " : "↗ ") + t.name,
          run: () => open(p),
        });
        b.ariaLabel = kind + " · " + t.name;
      } else name.append(t.name);
      tr.insertCell().textContent = p ? definition(p).label : "Token";
      for (const field of db.localFields!) {
        const cell = tr.insertCell();
        const key = field.id.slice(6) as "x" | "y" | "hidden";
        if (editable)
          editLocal(cell, w, scene, row, field, t.name, draw, (value) =>
            update(() => {
              if (key === "hidden") t.hidden = !!value;
              else if (
                typeof value === "number" &&
                Number.isFinite(value) &&
                Math.abs(value) <= 1e7
              )
                t[key] = value;
            }),
          );
        else cell.textContent = String(row.values[field.id]);
      }
      if (!editable) continue;
      const actions: Action[] = [];
      if (t.instance)
        actions.push({
          label: "Promote to page",
          run: () => update(() => promote(w, scene, t, t.name)),
        });
      else if (p)
        actions.push({
          label: "Convert to instance",
          run: () => update(() => bind(w, t, p, "instance")),
        });
      actions.push(
        {
          label: "Copy token",
          run: () => {
            copyPlacement(w, t);
            draw();
          },
        },
        { label: "Duplicate", run: () => update(() => board.add(t, t)) },
        {
          label: "Remove from scene",
          destructive: true,
          run: async () => {
            if (
              !t.instance ||
              (await confirmAction(
                "Remove " + t.name + " and its embedded document?",
              ))
            )
              update(() => board.remove(t.id));
          },
        },
      );
      entryButton(name).onclick = tr.oncontextmenu = (e) =>
        contextMenu(e, actions);
    }
  }
  panel.ontoggle = draw;
  const sync = (e: Event) => {
    if ((e as CustomEvent).detail === id) draw();
  };
  window.addEventListener("scene-objects", sync);
  draw();
  return () => window.removeEventListener("scene-objects", sync);
}
