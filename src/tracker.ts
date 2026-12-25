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
import { recordEvent } from "./chat";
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
  shell: HTMLElement,
  w: Workspace,
  table: Table,
  locate: (t: Token) => void,
  notify: (msg: string) => void,
) {
  const id = table.board.data.id,
    key = "gummer.combat." + id;
  let local: Combat | undefined = w.remote
    ? undefined
    : (JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined);
  const gm = w.referee,
    panel = node(shell.querySelector<HTMLElement>(".playfield")!, "section");
  panel.className = "turnTracker panel";
  panel.ariaLabel = "Turn tracker";
  panel.onkeydown = (e) => e.stopPropagation();
  let draft: Set<string> | undefined,
    expanded = true,
    lastTurn = "";
  const launch = button(shell.querySelector("header")!, "Start combat", () => {
    draft = new Set(
      table.board.data.tokens.filter((t) => !t.hidden).map((t) => t.id),
    );
    draw();
  });
  const get = () => (w.remote ? w.events.find((e) => e.board === id) : local);
  function save() {
    if (local) localStorage.setItem(key, JSON.stringify(local));
    else localStorage.removeItem(key);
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
    launch.hidden = !gm || !!e || !!draft;
    launch.disabled = !tokens.length;
    launch.title = tokens.length
      ? "Start combat"
      : "Place tokens to start combat";
    panel.hidden = !e && !draft;
    table.activeTurn = e?.phase === "running" ? (e.current ?? "") : "";
    table.invalidate();
    const scroll = panel.querySelector(".turnRows")?.scrollTop ?? 0;
    panel.replaceChildren();
    function send(action: Command["action"], token?: string, score?: number) {
      const cmd = {
        action,
        eventId: e?.id,
        revision: e?.revision,
        token,
        score,
        ids: draft ? [...draft] : undefined,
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
        recordEvent(announcement(e, local));
        draw();
      } catch (err) {
        notify((err as Error).message);
      }
    }
    if (draft) {
      const top = node(panel, "div");
      node(top, "b", "Choose combatants");
      button(top, "Cancel", () => {
        draft = undefined;
        draw();
      });
      const rows = node(panel, "section");
      rows.className = "turnRows";
      for (const t of tokens) {
        const row = node(rows, "label"),
          box = node(row, "input");
        box.type = "checkbox";
        box.checked = draft.has(t.id);
        row.append(t.name + (t.hidden ? " · Hidden" : ""));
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
      expanded = true;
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
    summary.title = "Drag to move · Double-click to recenter";
    summary.ondblclick = () => panel.removeAttribute("style");
    summary.onpointerdown = (event) => {
      const box = panel.getBoundingClientRect(),
        area = panel.parentElement!.getBoundingClientRect();
      summary.setPointerCapture(event.pointerId);
      summary.onpointermove = (v) => {
        panel.style.transform = "none";
        panel.style.left =
          Math.max(
            0,
            Math.min(
              area.width - box.width,
              box.left - area.left + v.clientX - event.clientX,
            ),
          ) + "px";
        panel.style.top =
          Math.max(
            0,
            Math.min(
              area.height - box.height,
              box.top - area.top + v.clientY - event.clientY,
            ),
          ) + "px";
      };
      summary.onlostpointercapture = () => (summary.onpointermove = null);
    };
    if (mine(current) && running) {
      if (lastTurn !== e.id + e.round + e.current)
        notify("Your turn · " + current!.name);
      button(top, "End turn", () => send("next", current!.id));
    }
    lastTurn = running ? e.id + e.round + e.current : "";
    button(
      top,
      expanded ? "−" : "+ ",
      () => {
        expanded = !expanded;
        draw();
      },
      expanded ? "Collapse tracker" : "Expand tracker",
    );
    if (!expanded) return;
    const rows = node(panel, "section");
    rows.className = "turnRows";
    for (const [i, p] of e.participants.entries()) {
      const t = tokens.find((t) => t.id === p.id);
      if (!t) continue;
      const row = node(rows, "div");
      if (e.current === p.id) row.setAttribute("aria-current", "true");
      const who = button(
        row,
        t.name + (t.hidden ? " · Hidden" : ""),
        () => locate(t),
        "Locate " + t.name,
      );
      who.className = "turnName";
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
      button(tools, "Roll remaining", () => send("fill"));
      button(tools, "Begin", () => send("begin")).className = "accent";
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
  window.addEventListener("combat-update", draw);
  return {
    draw,
    dispose: () => window.removeEventListener("combat-update", draw),
  };
}
