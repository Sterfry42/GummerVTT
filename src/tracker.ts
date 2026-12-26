import { contextMenu, resolve } from "./commands";
import type { boardPanels } from "./panels";
import type { Action } from "./commands";
import {
  transition,
  initiative,
  announcement,
  reconcile,
  type Combat,
  type Command,
} from "./events";
import type { Workspace } from "./storage";
import type { Table } from "./view";
import type { Token } from "./model";
import { readSheet } from "./sections";
import { face } from "./identity";
import { prefs } from "./players";
import { recordEvent, recordInitiative } from "./chat";
import "./tracker.css";

function node<K extends keyof HTMLElementTagNameMap>(
  root: HTMLElement,
  tag: K,
  text = "",
) {
  const el = document.createElement(tag);
  el.textContent = text;
  root.append(el);
  return el;
}
function button(
  root: HTMLElement,
  label: string,
  run: () => void,
  title = label,
) {
  const b = node(root, "button", label);
  b.title = title;
  b.ariaLabel = title;
  b.onclick = run;
  return b;
}
export function tracker(
  panels: ReturnType<typeof boardPanels>,
  w: Workspace,
  table: Table,
  locate: (t: Token) => void,
  notify: (msg: string) => void,
  refresh: () => void,
) {
  const id = table.board.data.id,
    key = "gummer.combat." + id;
  let local: Combat | undefined = w.remote
    ? undefined
    : (JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined);
  const gm = w.referee,
    panel = document.createElement("section");
  panel.className = "turnTracker";
  panel.ariaLabel = "Turn tracker";
  let initial = true;
  let draft: Set<string> | undefined,
    lastTurn = "",
    seen = "";
  const show = panels.add({
    id: "combat",
    title: "Combat",
    scope: "view",
    content: panel,
  });
  function choose() {
    draft = new Set(
      table.board.data.tokens.filter((t) => !t.hidden).map((t) => t.id),
    );
    draw();
  }
  const get = () => (w.remote ? w.events.find((e) => e.board === id) : local);
  function save() {
    if (local) localStorage.setItem(key, JSON.stringify(local));
    else localStorage.removeItem(key);
  }
  let dispatch: (
    action: Command["action"],
    token?: string,
    score?: number,
    ids?: string[],
  ) => void;
  function actions(t: Token): Action[] {
    const e = get(),
      p = e?.participants.find((p) => p.id === t.id);
    const mine = !gm && !w.preview && table.canMove(t);
    if (!e)
      return gm
        ? [
            {
              label: "Choose for combat",
              run: () => {
                draft ??= new Set();
                draft.add(t.id);
                draw();
                show(true);
              },
            },
          ]
        : [];
    if (!p)
      return gm
        ? [
            {
              label: "Add to combat",
              run: () => {
                dispatch("add", t.id);
                show(true);
              },
            },
          ]
        : [];
    return [
      {
        label: "Roll initiative",
        visible: () => gm || (mine && p.score === undefined),
        run: () => dispatch("roll", t.id),
      },
      {
        label: "End turn",
        visible: () =>
          e.phase === "running" && t.id === e.current && (gm || mine),
        run: () => dispatch("next", t.id),
      },
      {
        label: "Remove from combat",
        visible: () => gm,
        run: () => {
          if (e.participants.length > 1 || confirm("End combat?"))
            dispatch("remove", t.id);
        },
      },
    ];
  }
  function draw() {
    const tokens = table.board.data.tokens;
    if (local) {
      const rev = local.revision;
      reconcile(local, tokens);
      if (!local.participants.length) local = undefined;
      if (local?.revision !== rev) save();
    }
    const e = get();
    if (e) draft = undefined;
    if (e && seen !== e.id) {
      seen = e.id;
      if (!panels.hasPlacement("combat") || !initial) show(true);
    }
    initial = false;
    if (!e) seen = "";
    table.activeTurn = e?.phase === "running" ? (e.current ?? "") : "";
    table.invalidate();
    const scroll = panel.querySelector(".turnRows")?.scrollTop ?? 0;
    panel.replaceChildren();
    function send(
      action: Command["action"],
      token?: string,
      score?: number,
      ids?: string[],
    ) {
      const cmd = {
        action,
        eventId: e?.id,
        revision: e?.revision,
        token,
        score,
        ids: ids ?? (draft ? [...draft] : undefined),
      };
      if (w.remote) {
        w.remote.event?.(id, cmd);
        return;
      }
      try {
        local = transition(
          e,
          id,
          tokens,
          cmd,
          true,
          () => true,
          (t) => {
            const page = w.pages.get(t.target?.objectId ?? "");
            return page && w.enabled("five.revised")
              ? initiative(t, readSheet(w, page))
              : 0;
          },
        );
        save();
        if (local && (action === "roll" || action === "fill")) {
          const rolls = local.participants.filter((p) =>
            action === "roll"
              ? p.id === token
              : e?.participants.find((old) => old.id === p.id)?.score ===
                undefined,
          );
          recordInitiative(id, rolls, tokens);
        }
        recordEvent(announcement(e, local));
        refresh();
      } catch (err) {
        notify((err as Error).message);
      }
    }
    dispatch = send;
    if (draft) {
      const top = node(panel, "div");
      node(top, "b", "Choose combatants");
      button(top, "Cancel", () => {
        draft = undefined;
        draw();
      });
      draft = new Set(tokens.filter((t) => draft!.has(t.id)).map((t) => t.id));
      const choices = node(panel, "div");
      button(choices, "Visible", choose);
      button(choices, "None", () => {
        draft = new Set();
        draw();
      });
      button(choices, "Selected", () => {
        draft = new Set(table.selection);
        draw();
      }).disabled = !table.board.find(table.selected);
      const rows = node(panel, "section");
      rows.className = "turnRows";
      for (const t of tokens) {
        const row = node(rows, "label"),
          box = node(row, "input");
        box.type = "checkbox";
        box.checked = draft.has(t.id);
        row.append(
          face(w, { token: t }),
          t.name + (t.hidden ? " · Hidden" : ""),
        );
        box.onchange = () => {
          if (box.checked) draft!.add(t.id);
          else draft!.delete(t.id);
          start.disabled = !draft!.size;
        };
      }
      const start = button(panel, "Set initiative", () => send("start"));
      start.disabled = !draft.size;
      return;
    }
    if (!e) {
      panel.removeAttribute("style");
      node(
        panel,
        "p",
        gm
          ? tokens.length
            ? "Choose participants, then roll or enter initiative."
            : "Place tokens on this scene to start combat."
          : "No combat in progress.",
      );
      if (gm)
        button(panel, "Choose combatants", choose).disabled = !tokens.length;
      lastTurn = "";
      return;
    }
    const current = tokens.find((t) => t.id === e.current);
    const mine = (t?: Token) => !!t && !gm && !w.preview && table.canMove(t);
    const running = e.phase === "running",
      setup = e.phase === "setup";
    const title = setup
      ? "Initiative"
      : (running ? "Round " : "Paused · ") + e.round;
    const top = node(panel, "div");
    const summary = node(
      top,
      "b",
      title + (setup ? "" : " · " + (current?.name ?? "GM turn")),
    );
    summary.role = "status";
    if (current) button(top, "Locate", () => locate(current));
    const changed = lastTurn !== e.id + e.round + e.current;
    if (mine(current) && running) {
      summary.textContent =
        "Your Turn · " + current!.name + " · Round " + e.round;
      if (lastTurn !== e.id + e.round + e.current)
        notify("Your Turn · " + current!.name);
      button(top, "End turn", () => send("next", current!.id));
    }
    lastTurn = running ? e.id + e.round + e.current : "";
    const rows = node(panel, "section");
    rows.className = "turnRows";
    for (const [i, p] of e.participants.entries()) {
      const t = tokens.find((t) => t.id === p.id);
      if (!t) continue;
      const row = node(rows, "div");
      if (e.current === p.id) {
        row.setAttribute("aria-current", "true");
        if (changed && prefs.motion) row.classList.add("turnArrival");
      }
      row.append(
        face(w, {
          token: t,
          action: () => locate(t),
          title: "Locate " + t.name,
        }),
      );
      if (
        running &&
        current &&
        e.participants.length > 1 &&
        e.participants[(i + e.participants.length - 1) % e.participants.length]
          .id === current.id
      )
        node(row, "small", "Next");
      if (running && current === t) node(row, "small", "Now");
      const who = button(
        row,
        t.name + (t.hidden ? " · Hidden" : ""),
        () => locate(t),
        "Locate " + t.name,
      );
      who.className = "turnName";
      row.oncontextmenu = (ev) =>
        contextMenu(
          ev,
          resolve(w, { kind: "combatant", token: t }, [
            { label: "Locate " + t.name, run: () => locate(t) },
            ...actions(t),
            {
              label: "Move up",
              visible: () => gm,
              enabled: () => i > 0,
              run: () => send("up", t.id),
            },
            {
              label: "Move down",
              visible: () => gm,
              enabled: () => i < e.participants.length - 1,
              run: () => send("down", t.id),
            },
          ]),
        );
      if (gm) {
        const score = node(row, "input");
        score.type = "number";
        score.min = "-999";
        score.max = "999";
        score.placeholder = "–";
        score.value = String(p.score ?? "");
        score.ariaLabel = "Initiative for " + t.name;
        score.title = p.die
          ? "d20 · " + p.die + " + (" + p.bonus + ")"
          : "Manual initiative";
        score.onchange = () => {
          if (score.value && score.checkValidity())
            send("set", p.id, score.valueAsNumber);
          else score.value = String(p.score ?? "");
        };
        score.onkeydown = (ev) => {
          if (ev.key === "Enter") score.blur();
        };
        button(row, "Roll", () => send("roll", p.id), "Roll for " + t.name);
        button(
          row,
          "↑",
          () => send("up", p.id),
          "Move " + t.name + " up",
        ).disabled = i === 0;
        button(
          row,
          "↓",
          () => send("down", p.id),
          "Move " + t.name + " down",
        ).disabled = i === e.participants.length - 1;
        button(
          row,
          "×",
          () => {
            if (e.participants.length > 1 || confirm("End combat?"))
              send("remove", p.id);
          },
          "Remove " + t.name,
        );
      } else if (mine(t) && p.score === undefined)
        button(row, "Roll initiative", () => send("roll", p.id));
      else node(row, "strong", String(p.score ?? "–"));
    }
    rows.scrollTop = scroll;
    if (!gm) return;
    const more = tokens.filter(
      (t) => !e.participants.some((p) => p.id === t.id),
    );
    if (more.length) {
      const add = node(panel, "select");
      add.ariaLabel = "Add combatant";
      add.add(new Option("+ Add combatant", ""));
      for (const t of more) add.add(new Option(t.name, t.id));
      add.onchange = () => {
        if (add.value) send("add", add.value);
      };
    }
    const tools = node(panel, "div");
    if (setup) {
      const missing = e.participants.filter(
        (p) => p.score === undefined,
      ).length;
      button(tools, "Roll remaining (" + missing + ")", () =>
        send("fill"),
      ).disabled = !missing;
      button(tools, "Begin", () => {
        if (
          !missing ||
          confirm("Begin with unrolled combatants in the current order?")
        )
          send("begin");
      }).className = "accent";
    } else if (running) {
      button(tools, "Back", () => send("previous")).disabled =
        e.round === 1 && e.current === e.participants[0]?.id;
      button(tools, "Next", () => send("next")).className = "accent";
      button(tools, "Pause", () => send("pause"));
    } else button(tools, "Resume", () => send("resume"));
    button(
      tools,
      "End",
      () => {
        if (confirm("End combat and clear turn order?")) send("end");
      },
      "End combat",
    );
  }
  window.addEventListener("combat-update", refresh);
  return {
    draw,
    get,
    group(add: boolean) {
      const e = get();
      if (!gm || !table.selection.size) return;
      if (
        !add &&
        e?.participants.every((p) => table.selection.has(p.id)) &&
        !confirm("End combat?")
      )
        return;
      draft = undefined;
      dispatch(
        add ? (e ? "include" : "start") : "exclude",
        undefined,
        undefined,
        [...table.selection],
      );
      show(true);
    },
    actions,
    dispose: () => window.removeEventListener("combat-update", refresh),
  };
}
