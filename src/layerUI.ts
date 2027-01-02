import { v4 as uuid } from "uuid";
import type { Table } from "./view";
import type { Point } from "./model";
import type { Workspace } from "./storage";
import { editInk, distance, sightPolygon, type InkEdit } from "./layers";
import { confirmAction } from "./popup";

export function layerTools(
  table: Table,
  ws: Workspace,
  bar: HTMLElement,
  commit: () => void,
  warn: (s: string) => void,
) {
  const board = () => table.board.data,
    owner = ws.user || "local",
    gm = ws.referee,
    readOnly = ws.preview || document.body.dataset.role === "spectator";
  const pref = "gummer.pen." + owner,
    hideKey = pref + "." + board().id;
  let color =
    localStorage.getItem(pref) ??
    ["#ff856b", "#70e2bf", "#e9b4ff", "#ffd569", "#82caff"][
      Math.floor(Math.random() * 5)
    ];
  localStorage.setItem(pref, color);
  let width = 5,
    hidden = localStorage.getItem(hideKey) === "1",
    mode = "",
    preview = false,
    chain: Point | undefined,
    points: Point[] = [],
    pointer = -1,
    move: Point | undefined;
  const mask = document.createElement("canvas"),
    fog = document.createElement("canvas");
  function send(edit: InkEdit) {
    if (!gm && ws.remote) {
      ws.remote.ink?.(board().id, edit);
      return;
    }
    if (editInk(board(), edit, owner, gm)) commit();
    else warn("Drawing limit reached. Clear some strokes.");
  }
  function controls(reset = false) {
    const b = board(),
      tool = table.tool;
    bar.replaceChildren();
    if (reset) {
      mode = "";
      chain = undefined;
      preview = false;
      cancel();
    }
    bar.hidden = !["draw", "wall", "fog"].includes(tool);
    if (bar.hidden) return;
    function button(label: string, run: () => void, active = false) {
      const n = document.createElement("button");
      n.textContent = label;
      n.classList.toggle("active", active);
      n.onclick = () => {
        run();
        controls();
        table.invalidate();
      };
      bar.append(n);
    }
    function options(names: string[]) {
      mode ||= names[0];
      for (const n of names)
        button(
          n,
          () => {
            chain = undefined;
            mode = n;
          },
          mode === n,
        );
    }
    if (tool === "draw") {
      button(hidden ? "Show drawings" : "Hide for me", () => {
        hidden = !hidden;
        localStorage.setItem(hideKey, hidden ? "1" : "0");
      });
      if (gm)
        button(b.lockedInk ? "Allow players" : "Disable players", () => {
          b.lockedInk = !b.lockedInk;
          commit();
        });
      if (readOnly || (!gm && b.lockedInk)) {
        bar.append(" Drawing disabled");
        return;
      }
      if (!hidden) {
        const picker = document.createElement("input");
        picker.type = "color";
        picker.value = color;
        picker.ariaLabel = "Pen color";
        picker.oninput = () =>
          localStorage.setItem(pref, (color = picker.value));
        bar.append(picker);
        const size = document.createElement("select");
        size.ariaLabel = "Line width";
        for (const [i, v] of [2, 5, 10].entries())
          size.add(
            new Option(
              ["Fine", "Medium", "Bold"][i],
              String(v),
              false,
              v === width,
            ),
          );
        size.onchange = () => (width = Number(size.value));
        bar.append(size);
        options(["Pen", "Erase"]);
        button("Undo mine", () => {
          const s = b.ink?.filter((s) => s.owner === owner).at(-1);
          if (s) send({ remove: s.id });
        });
      }
      button("Clear mine", async () => {
        if (await confirmAction("Remove all your drawings?", "Clear mine"))
          send({ clear: true });
      });
      if (gm)
        button("Clear all", async () => {
          if (
            await confirmAction(
              "Remove everyone’s drawings from this scene?",
              "Clear all",
            )
          ) {
            b.ink = [];
            commit();
          }
        });
    } else if (gm) {
      if (tool === "wall") {
        options([
          "Wall",
          "Door",
          "Open / close",
          "Move joint",
          "Split",
          "Erase",
        ]);
        button("End line", () => (chain = undefined));
        button(
          preview ? "Exit preview" : "Preview selected",
          () => {
            if (!table.selected && !preview)
              return warn("Select a token first");
            preview = !preview;
          },
          preview,
        );
        bar.append("Click corners or drag · Alt for free placement");
      } else {
        options(["Conceal", "Reveal"]);
        button("Reset fog", async () => {
          if (await confirmAction("Remove all manual fog?", "Reset")) {
            b.fog = [];
            commit();
          }
        });
        bar.append("Drag a rectangle");
      }
    }
  }
  function cancel() {
    points = [];
    pointer = -1;
    move = undefined;
    table.invalidate();
  }
  function snap(p: Point, e: PointerEvent) {
    if (
      table.tool !== "wall" ||
      e.altKey ||
      mode === "Erase" ||
      mode === "Split" ||
      mode === "Open / close"
    )
      return p;
    const joint = board()
      .walls?.flatMap((w) => [w.a, w.b])
      .find((a) => distance(a, p, p) < 10 / table.zoom);
    if (joint) return { ...joint };
    const g = board().grid,
      align = (v: number, o: number) =>
        o + Math.round((v - o) / g.step) * g.step;
    return g.snap !== e.shiftKey
      ? { x: align(p.x, g.offsetX), y: align(p.y, g.offsetY) }
      : p;
  }
  function start(e: PointerEvent, p: Point) {
    if (!["draw", "wall", "fog"].includes(table.tool)) return false;
    if (
      readOnly ||
      (!gm && (board().lockedInk || table.tool !== "draw")) ||
      (table.tool === "draw" && hidden)
    )
      return true;
    pointer = e.pointerId;
    const a = snap(p, e);
    points = [chain ?? a, a];
    if (mode === "Move joint")
      move = board()
        .walls?.flatMap((w) => [w.a, w.b])
        .find((q) => distance(q, a, a) < 10 / table.zoom);
    return true;
  }
  function drag(e: PointerEvent, p: Point, end = false) {
    if (pointer !== e.pointerId) return false;
    const b = board(),
      tool = table.tool,
      a = points[0],
      q = snap(p, e);
    if (mode === "Pen") {
      if (
        points.length < 2048 &&
        distance(q, points.at(-1)!, points.at(-1)!) > 1 / table.zoom
      )
        points.push(q);
    } else points[1] = q;
    table.invalidate();
    if (!end) return true;
    const near = (p: Point, r: Point) => distance(q, p, r) < 10 / table.zoom;
    if (tool === "draw") {
      if (mode === "Erase") {
        const hit = b.ink
          ?.slice()
          .reverse()
          .find(
            (s) =>
              (gm || s.owner === owner) &&
              s.points.some((p, i) => near(p, s.points[i + 1] ?? p)),
          );
        if (hit) send({ remove: hit.id });
      } else
        send({ add: { id: uuid(), owner, color, width, points } });
    } else if (tool === "fog") {
      if ((b.fog?.length ?? 0) >= 512)
        warn("Reset fog before adding more areas");
      else if (a.x !== q.x && a.y !== q.y) {
        (b.fog ??= []).push({ a, b: q, reveal: mode === "Reveal" });
        commit();
      }
    } else {
      const walls = (b.walls ??= []),
        hit = walls.find((w) => near(w.a, w.b));
      if (mode === "Move joint") {
        if (move) {
          for (const w of walls)
            for (const k of ["a", "b"] as const)
              if (!distance(move, w[k], w[k])) w[k] = q;
          commit();
        }
      } else if (mode === "Split" && hit && walls.length < 512) {
        const x = hit.b.x - hit.a.x,
          y = hit.b.y - hit.a.y;
        const t = ((q.x - hit.a.x) * x + (q.y - hit.a.y) * y) / (x * x + y * y);
        if (t > 0 && t < 1) {
          const joint = { x: hit.a.x + x * t, y: hit.a.y + y * t };
          walls.push({ ...hit, a: joint });
          hit.b = joint;
          commit();
        }
      } else if (mode === "Erase") {
        if (hit) {
          walls.splice(walls.indexOf(hit), 1);
          commit();
        }
      } else if (mode === "Open / close") {
        if (hit?.door) {
          hit.open = !hit.open;
          commit();
        } else warn("Choose a door");
      } else if (walls.length >= 512) warn("Wall limit reached");
      else if (mode === "Door" && hit && distance(a, q, q) < 1) {
        hit.door = !hit.door;
        hit.open = false;
        commit();
        chain = undefined;
      } else {
        if (distance(a, q, q) > 1) {
          walls.push({ a, b: q, door: mode === "Door" });
          commit();
        }
        chain = q;
      }
    }
    cancel();
    return true;
  }
  function paint(c: CanvasRenderingContext2D) {
    const b = board(),
      z = table.zoom,
      walls = b.walls ?? [],
      { width: w, height: h } = c.canvas;
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    function line(path: Point[], color: string, width: number) {
      c.beginPath();
      for (const p of path) c.lineTo(p.x, p.y);
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    }
    if (!hidden) {
      for (const s of b.ink ?? []) line(s.points, s.color, s.width);
      if (points.length && mode === "Pen") line(points, color, width);
    }
    if (b.fog?.length || (walls.length && (!gm || preview))) {
      const ctx = (canvas: HTMLCanvasElement) => {
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const m = canvas.getContext("2d")!;
        m.resetTransform();
        m.globalCompositeOperation = "source-over";
        m.clearRect(0, 0, w, h);
        m.fillStyle = "#121620";
        return m;
      };
      const m = ctx(mask);
      if (walls.some((w) => !w.door || !w.open) && (!gm || preview)) {
        m.fillRect(0, 0, w, h);
        m.setTransform(c.getTransform());
        m.globalCompositeOperation = "destination-out";
        for (const eye of b.tokens.filter((t) =>
          gm ? t.id === table.selected : (t as { movable?: boolean }).movable,
        )) {
          const radius =
            2 *
            (Math.hypot(w, h) / z + distance(eye, table.center, table.center));
          m.beginPath();
          for (const p of sightPolygon(eye, walls, radius)) m.lineTo(p.x, p.y);
          m.fill();
        }
      }
      const f = ctx(fog);
      f.setTransform(c.getTransform());
      for (const { a, b: q, reveal } of b.fog ?? []) {
        f.globalCompositeOperation = reveal ? "destination-out" : "source-over";
        f.fillRect(a.x, a.y, q.x - a.x, q.y - a.y);
      }
      m.resetTransform();
      m.globalCompositeOperation = "source-over";
      m.drawImage(fog, 0, 0);
      c.save();
      c.resetTransform();
      c.globalAlpha = gm && !preview ? 0.46 : 1;
      c.drawImage(mask, 0, 0);
      c.restore();
    }
    if (table.tool === "wall" && gm) {
      for (const w of walls) {
        if (w.open) c.setLineDash([6 / z, 6 / z]);
        line(
          [w.a, w.b],
          w.door ? (w.open ? "#77edb1" : "#ffc578") : "#ff8194",
          4 / z,
        );
        c.setLineDash([]);
        for (const p of [w.a, w.b]) {
          c.fillStyle = "#fff";
          c.beginPath();
          c.arc(p.x, p.y, 3 / z, 0, 7);
          c.fill();
        }
      }
      if (points.length) line(points, "white", 2 / z);
      else if (chain && table.pointer)
        line([chain, table.pointer], "#ffffffaf", 2 / z);
    }
    if (table.tool === "fog" && points.length) {
      const [a, q] = points;
      c.fillStyle = mode === "Reveal" ? "#67efbb66" : "#111522aa";
      c.fillRect(a.x, a.y, q.x - a.x, q.y - a.y);
    }
    c.restore();
  }
  return { start, drag, paint, controls, cancel };
}
