import {
  discover,
  execute,
  applyEffect,
  distance,
  inArea,
  type PlayAction,
  type Context,
  type RequestAction,
  type Config,
} from "./actions";
import { approveEffect, submitAction, rollAudience, type Entry } from "./chat";
import { readSheet, writeSheet } from "./sections";
import { sheetData, sheetFor } from "./entities";
import type { Page } from "./packages/registry";
import { isType } from "./packages/policy";
import type { Token, Point } from "./model";
import type { Workspace } from "./storage";
import type { Table } from "./view";
import type { Combat } from "./events";
import type { Action } from "./commands";
import { notify } from "./tabletop";
import { shift } from "./modifiers";
import { face } from "./identity";
import "./actions.css";
type Scene = {
  table: Table;
  shell: HTMLElement;
  combat: () => Combat | undefined;
  commit: () => void;
  render: () => void;
};
const scenes = new WeakMap<Workspace, Scene>();
export function canAct(w: Workspace, p?: Page) {
  return (
    !!p &&
    !w.preview &&
    !!sheetFor(w, p.typeId)?.placeable &&
    (w.referee ||
      (p.id === w.activePC &&
        (p as Page & { right?: string }).right === "owner"))
  );
}
function context(
  w: Workspace,
  page?: Page,
  origin?: Token,
): Context | undefined {
  const scene = scenes.get(w),
    table = scene?.table,
    board = table?.board.data,
    event = scene?.combat();
  const selected = table?.group;
  let token = origin && table?.board.find(origin.id);
  if (!page && !token && w.referee) {
    if (selected && selected.length > 1) return;
    const current = table?.board.find(table.activeTurn);
    token =
      selected?.[0] ??
      (current &&
      !(current as Token & { playerControlled?: boolean }).playerControlled
        ? current
        : undefined);
  }
  const actor =
    page ?? w.pages.get(token?.target?.objectId ?? w.activePC ?? "");
  if (!actor || !canAct(w, actor)) return;
  if (!token) {
    const possible =
      board?.tokens.filter((t) => t.target?.objectId === actor.id) ?? [];
    token =
      possible.find((t) => t.id === table?.selected) ??
      possible.find((t) => t.id === event?.current) ??
      (possible.length === 1 && !possible[0].instance
        ? possible[0]
        : undefined);
  }
  if (token && token.target?.objectId !== actor.id) return;
  return {
    actor: sheetData(w, actor, token),
    token,
    event,
    board,
    enabled: (id) => w.enabled(id),
    read: (id) => {
      const p = w.pages.get(id);
      return p && readSheet(w, p);
    },
  };
}
function el<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  k: K,
  text = "",
) {
  const n = document.createElement(k);
  n.textContent = text;
  host.append(n);
  return n;
}
function button(host: HTMLElement, text: string, run: () => void) {
  const b = el(host, "button", text);
  b.type = "button";
  b.onclick = run;
  return b;
}
function modal(w: Workspace, c: Context, title: string) {
  const d = el(document.body, "dialog");
  d.className = "playPicker";
  d.onclose = () => d.remove();
  const header = el(d, "header");
  header.append(face(w, { page: c.actor, token: c.token }));
  el(header, "b", title + " · " + (c.token?.name || c.actor.title));
  button(header, "×", () => d.close()).ariaLabel = "Close";
  d.showModal();
  return d;
}
function storageKey(w: Workspace, c: Context) {
  return "gummer.actions." + w.user + "." + c.actor.id;
}
function settings(
  w: Workspace,
  c: Context,
): { favorite: string[]; recent: string[]; default?: string } {
  return JSON.parse(
    localStorage.getItem(storageKey(w, c)) ?? '{"favorite":[],"recent":[]}',
  );
}
function save(w: Workspace, c: Context, data: ReturnType<typeof settings>) {
  localStorage.setItem(storageKey(w, c), JSON.stringify(data));
}
function outOfRange(c: Context, a: PlayAction, t?: Token) {
  return !!(
    c.board &&
    c.token &&
    a.range &&
    t &&
    distance(c.board, c.token, t) > a.range
  );
}
function perform(w: Workspace, req: RequestAction) {
  try {
    const scene = scenes.get(w),
      p = w.pages.get(req.actor),
      t = req.token && scene?.table.board.find(req.token);
    if (
      !p ||
      !canAct(w, p) ||
      (req.token && !t) ||
      (req.board && scene?.table.board.data.id !== req.board)
    )
      throw Error("Open the original scene and character to use this action.");
    const c = context(w, p, t || undefined)!;
    if (!c) throw Error("Actor changed");
    submitAction(
      req,
      () => {
        const { card, changed } = execute(c, req);
        if (changed) {
          if (c.token?.instance) scene?.commit();
          else {
            writeSheet(w, p, c.actor);
            w.commit(p);
            scene?.render();
          }
        }
        return card;
      },
      c.token?.name ?? p.title,
    );
    const s = settings(w, c);
    s.recent = [req.action, ...s.recent.filter((k) => k !== req.action)].slice(
      0,
      6,
    );
    save(w, c, s);
  } catch (e) {
    notify((e as Error).message);
  }
}
export function setupActions(w: Workspace) {
  window.addEventListener("action-follow", (event) => {
    const { entry, target, half, response } = (
      event as CustomEvent<{
        entry: Entry;
        target?: string;
        half?: boolean;
        response?: boolean;
      }>
    ).detail;
    if (!entry.card || w.preview) return;
    if (!target) {
      if (entry.card.request) {
        if (
          entry.audience !== "public" &&
          !confirm("Roll again for " + rollAudience() + "?")
        )
          return;
        perform(w, entry.card.request);
      }
      return;
    }
    if (response && entry.card.response) {
      const scene = scenes.get(w),
        token = scene?.table.board.find(target);
      const c =
        token &&
        scene?.table.board.data.id === entry.board &&
        context(w, undefined, token);
      const a = c && discover(c).find((a) => a.id === entry.card?.response?.id);
      if (c && a) start(w, c, a, undefined, true);
      else notify("Open the original scene with a character that can respond.");
      return;
    }
    if (!w.referee) return;
    if (
      entry.card.targets.find((t) => t.id === target)?.verdict === "Miss" &&
      !confirm("Apply this missed attack anyway?")
    )
      return;
    try {
      approveEffect(entry, target, !!half, () => {
        const scene = scenes.get(w),
          t = scene?.table.board.find(target),
          page = w.pages.get(t?.target?.objectId ?? "");
        if (!scene || scene.table.board.data.id !== entry.board || !t || !page)
          throw Error("Open the original scene to apply this result.");
        const data = sheetData(w, page, t);
        applyEffect(entry.card!, t, data, half);
        if (t.instance) scene.commit();
        else {
          writeSheet(w, page, data);
          w.commit(page);
          scene.render();
        }
      });
    } catch (e) {
      notify((e as Error).message);
    }
  });
}
function configure(
  w: Workspace,
  c: Context,
  a: PlayAction,
  targets: Token[],
  point?: Point,
) {
  const d = modal(w, c, a.name);
  const body = el(d, "section");
  el(body, "strong", targets.map((t) => t.name).join(", ") || "No target");
  el(
    body,
    "small",
    [
      a.detail,
      a.warning,
      targets.some((t) => outOfRange(c, a, t)) ? "Outside listed range" : "",
      rollAudience(),
    ]
      .filter(Boolean)
      .join(" · "),
  );
  if (a.description) el(body, "p", a.description);
  function choose(name: string, options: [string, string][]) {
    const label = el(body, "label", name),
      select = el(label, "select");
    for (const [value, text] of options) select.add(new Option(text, value));
    return select;
  }
  const mode = choose("Roll", [
    ["0", "Normal"],
    ["1", "Advantage"],
    ["-1", "Disadvantage"],
  ]);
  const modifier = el(el(body, "label", "Attack / check adjustment"), "input");
  modifier.type = "number";
  modifier.value = "0";
  const ability = a.abilities?.length
    ? choose(
        "Casting ability",
        a.abilities.map((k) => [k, k.toUpperCase()]),
      )
    : undefined;
  const slot = a.levels?.length
    ? choose(
        "Spell slot",
        a.levels.map((l) => [
          String(l.value),
          "Level " + l.value + " · " + l.remaining + " remaining",
        ]),
      )
    : undefined;
  if (slot)
    slot.value = String(
      a.levels!.find((l) => l.remaining)?.value ?? a.levels![0].value,
    );
  const trained = a.weapon
    ? choose("Proficiency", [
        ["yes", "Proficient"],
        ["no", "Untrained"],
      ])
    : undefined;
  const info = el(body, "small");
  const options = (): Config => ({
    mode: Number(mode.value),
    modifier: Number(modifier.value),
    ability: ability?.value,
    level: slot ? Number(slot.value) : undefined,
    untrained: trained?.value === "no",
  });
  const run = button(body, "Execute", () => {
    if (!run.disabled) {
      d.close();
      perform(w, request(c, a, targets, options(), point));
    }
  });
  run.className = "accent";
  function update() {
    try {
      const plan = a.plan(options());
      run.disabled = false;
      info.textContent =
        plan.steps.map((s) => s.label + " " + s.expr).join(" · ") ||
        "Post to chat";
      if (
        !Number.isSafeInteger(Number(modifier.value)) ||
        Math.abs(Number(modifier.value)) > 999
      )
        throw Error("Enter an integer from −999 to 999");
    } catch (e) {
      run.disabled = true;
      info.textContent = (e as Error).message;
    }
  }
  body.oninput = update;
  update();
  button(body, "Post for manual resolution · no cost", () => {
    d.close();
    perform(w, request(c, a, targets, { manual: true }, point));
  });
}
function request(
  c: Context,
  a: PlayAction,
  targets: Token[],
  config: Config,
  point?: Point,
): RequestAction {
  return {
    actor: c.actor.id,
    token: c.token?.id,
    board: c.board?.id,
    action: a.id,
    targets: targets.map((t) => t.id),
    config,
    point,
  };
}
function start(
  w: Workspace,
  c: Context,
  a: PlayAction,
  target?: Token,
  force = shift,
) {
  if (a.unavailable) {
    notify(a.unavailable);
    return;
  }
  const finish = (ts: Token[], point?: Point) => {
    if (
      force ||
      shift ||
      a.levels ||
      a.weapon ||
      a.abilities ||
      a.warning ||
      ts.some((t) => outOfRange(c, a, t))
    )
      configure(w, c, a, ts, point);
    else perform(w, request(c, a, ts, {}, point));
  };
  if (a.target === "self") return finish(c.token ? [c.token] : []);
  if (a.target === "optional") return finish(target ? [target] : []);
  if (a.target === "single" && target) return finish([target]);
  if (!scenes.has(w)) {
    document
      .querySelectorAll<HTMLDialogElement>("dialog[open]")
      .forEach((d) => d.close());
    window.dispatchEvent(new Event("action-board"));
    const next = context(w, w.pages.get(c.actor.id));
    if (next?.board) c = next;
  }
  const scene = scenes.get(w);
  if (!scene || !c.board) {
    notify("Open a scene to choose targets.");
    return;
  }
  const { table, shell } = scene;
  document
    .querySelectorAll<HTMLDialogElement>("dialog[open]")
    .forEach((d) => d.close());
  table.stopAim();
  table.cancel();
  const prior = new Set(table.targets);
  table.targets.clear();
  if (target) table.targets.add(target.id);
  else if (a.target === "multiple")
    for (const id of prior) table.targets.add(id);
  const strip = el(shell.querySelector<HTMLElement>(".playfield")!, "div");
  strip.className = "aimStrip panel";
  const status = el(
    strip,
    "b",
    a.name + " · " + (a.target === "area" ? "Choose center" : "Select target"),
  );
  const list = el(strip, "select");
  list.ariaLabel = "Select target";
  list.add(new Option("Choose token…", ""));
  for (const t of c.board.tokens) list.add(new Option(t.name, t.id));
  const done = () => {
    const ts = table.board.data.tokens.filter((t) => table.targets.has(t.id));
    if (!ts.length) {
      notify("Choose at least one target");
      return;
    }
    table.stopAim();
    finish(ts);
  };
  if (a.target === "multiple") button(strip, "Continue", done);
  button(strip, "Cancel", () => table.stopAim());
  const hint = a.name + (a.range ? " · " + a.range + " squares" : "");
  table.aim = {
    hint,
    radius: a.radius,
    valid: (t) => !outOfRange(c, a, t),
    cancel: () => {
      strip.remove();
      table.targets = prior;
    },
    click: (p, t) => {
      if (a.target === "area") {
        const ts = inArea(c.board!, p, a.radius!);
        if (!ts.length) {
          notify("No targets in area");
          return;
        }
        table.stopAim();
        finish(ts, p);
        return;
      }
      if (!t) return;
      if (a.target === "multiple") {
        if (!table.targets.delete(t.id)) table.targets.add(t.id);
        status.textContent = a.name + " · " + table.targets.size + " chosen";
        table.invalidate();
      } else {
        table.stopAim();
        finish([t]);
      }
    },
  };
  list.onchange = () => {
    const t = table.board.find(list.value);
    if (t) table.aim?.click({ x: t.x, y: t.y }, t, false);
    list.value = "";
  };
  shell.focus();
  table.invalidate();
}
function picker(
  w: Workspace,
  c: Context,
  target?: Token,
  filter = "",
  group = "",
  entryId?: string,
) {
  const all = discover(c).filter((a) => !entryId || a.entryId === entryId);
  if (!all.length) {
    notify("No actions available for this character.");
    return;
  }
  const data = settings(w, c),
    d = modal(w, c, target ? "Actions → " + target.name : "Actions");
  const search = el(d, "input");
  search.type = "search";
  search.placeholder = "Search attacks, spells, items and abilities";
  search.value = filter;
  const option = el(d, "label", "Configure before use");
  const configureFirst = el(option, "input");
  configureFirst.type = "checkbox";
  const list = el(d, "div");
  list.className = "playList";
  el(
    d,
    "small",
    "↑ ↓ Navigate · Enter choose · Shift configures · ★ Favorite · ◎ Default melee",
  );
  let index = 0,
    buttons: HTMLButtonElement[] = [];
  const sort = (a: PlayAction) =>
    a.unavailable
      ? 100
      : target && outOfRange(c, a, target)
        ? 50
        : a.group === group
          ? -10
          : data.favorite.includes(a.id)
            ? 0
            : data.recent.includes(a.id)
              ? 1 + data.recent.indexOf(a.id) * 0.1
              : target && a.target === "self"
                ? 10
                : 4;
  function draw() {
    list.replaceChildren();
    buttons = [];
    index = 0;
    const groups = new Map<string, HTMLElement>();
    for (const a of all.slice().sort((a, b) => sort(a) - sort(b))) {
      if (
        !search.value
          .toLowerCase()
          .trim()
          .split(/\s+/)
          .every((s) =>
            [a.name, a.source, a.group, a.detail]
              .join(" ")
              .toLowerCase()
              .includes(s),
          )
      )
        continue;
      const key =
        a.group === group
          ? group
          : data.favorite.includes(a.id)
            ? "Favorites"
            : data.recent.includes(a.id)
              ? "Recent"
              : a.group;
      if (!groups.has(key)) {
        const details = el(list, "details");
        details.open = true;
        el(details, "summary", key);
        groups.set(key, details);
      }
      const row = el(groups.get(key)!, "div");
      const b = button(row, a.name, () => {
        d.close();
        start(w, c, a, target, configureFirst.checked || shift);
      });
      b.disabled = !!a.unavailable;
      b.title = a.description || a.name;
      el(
        b,
        "small",
        [
          a.detail,
          a.unavailable || a.warning,
          outOfRange(c, a, target) ? "Outside range" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );

      const fav = data.favorite.includes(a.id);
      button(row, fav ? "★" : "☆", () => {
        data.favorite = fav
          ? data.favorite.filter((k) => k !== a.id)
          : [...data.favorite, a.id];
        save(w, c, data);
        draw();
      }).ariaLabel = "Favorite " + a.name;
      if (a.melee && !a.unavailable)
        button(row, data.default === a.id ? "◉" : "◎", () => {
          data.default = a.id;
          save(w, c, data);
          draw();
        }).title = "Default melee attack";
    }
    if (!groups.size) el(list, "p", "No matching actions.");
    highlight();
  }
  function highlight() {
    buttons = Array.from(
      list.querySelectorAll<HTMLButtonElement>(
        "details[open] div>button:first-child:not(:disabled)",
      ),
    );
    index = Math.max(0, Math.min(index, buttons.length - 1));
    buttons.forEach((b, i) => b.classList.toggle("chosen", i === index));
    buttons[index]?.scrollIntoView({ block: "nearest" });
  }
  search.oninput = draw;
  search.onkeydown = (e) => {
    highlight();
    if (e.key === "Enter") {
      e.preventDefault();
      buttons[index]?.click();
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      index = Math.max(
        0,
        Math.min(buttons.length - 1, index + (e.key === "ArrowDown" ? 1 : -1)),
      );
      highlight();
    }
  };
  draw();
  search.focus();
  search.select();
}
export function hasActions(w: Workspace, p: Page, t?: Token) {
  const c = context(w, p, t);
  return !!c && discover(c).length > 0;
}
export function sheetActions(
  w: Workspace,
  p: Page,
  t?: Token,
  filter = "",
  entryId?: string,
) {
  const c = context(w, p, t);
  if (!c) return;
  const exact = entryId
    ? discover(c).filter((a) => a.entryId === entryId)
    : filter
      ? discover(c).filter((a) => a.name === filter || a.source === filter)
      : [];
  if (exact.length === 1 && !exact[0].unavailable) start(w, c, exact[0]);
  else picker(w, c, undefined, entryId ? "" : filter, "", entryId);
}
export function installActions(w: Workspace, scene: Scene) {
  scenes.set(w, scene);
  const { table } = scene;
  const actor = () => context(w);
  table.attackPreview = (t, point) => {
    const e = scene.combat();
    if (e?.phase !== "running" || !e.participants.some((p) => p.id === t.id))
      return;
    const c = context(w, undefined, t);
    if (!c) return;
    const ts = table.board.data.tokens.filter(
      (x) =>
        x !== t &&
        Math.hypot(x.x - point.x, x.y - point.y) <
          table.board.data.grid.step * x.size * 0.4,
    );
    if (!ts.length) return;
    const side = (t: Token) =>
      t.properties?.side ??
      (isType(w.pages.get(t.target?.objectId ?? "")?.typeId ?? "", "core.pc")
        ? "party"
        : t.instance
          ? "hostile"
          : undefined);
    const target = ts[0];
    if (
      !side(t) ||
      !side(target) ||
      side(t) === "neutral" ||
      side(target) === "neutral" ||
      side(t) === side(target) ||
      !e.participants.some((p) => p.id === target.id)
    )
      return;
    const choices = discover(c).filter((a) => a.melee && !a.unavailable);
    const a =
      choices.find((a) => a.id === settings(w, c).default) ?? choices[0];
    const problem =
      ts.length > 1
        ? "Overlapping targets"
        : !a
          ? "No melee attack"
          : outOfRange(c, a, target)
            ? "Outside melee range"
            : "";
    return {
      hint:
        (problem || a.name + " → " + target.name + " · " + a.detail) +
        " · Shift moves",
      run: () => {
        if (problem) {
          notify(problem + " · Shift-drag to move");
          return;
        }
        start(w, c, a, target, true);
      },
    };
  };
  function menu(t?: Token): Action[] {
    if (table.selection.size > 1 && w.referee) return [];
    const c = actor() ?? (t ? context(w, undefined, t) : undefined);
    if (!c) return [];
    const target = t && t !== c.token ? t : undefined;
    const all = discover(c);
    if (!all.length) return [];
    const entries: Action[] = [
      { label: "Actions", primary: true, run: () => picker(w, c, target) },
    ];
    for (const [name, group] of [
      ["Attack", "Attacks"],
      ["Cast spell", "Spells"],
      ["Use item", "Items"],
      ["Abilities", "Abilities"],
    ]) {
      if (all.some((a) => a.group === group))
        entries.push({
          label: name,
          run: () => picker(w, c, target, "", group),
        });
    }
    if (
      target &&
      w.referee &&
      canAct(w, w.pages.get(t?.target?.objectId ?? ""))
    )
      entries.push({
        label: "Act as " + target.name,
        run: () =>
          sheetActions(w, w.pages.get(target.target!.objectId)!, target),
      });
    return entries;
  }
  return {
    actor,
    menu,
    commands: () => {
      const c = actor();
      if (!c) return [];
      return discover(c).map((a) => ({
        label: a.group + " · " + a.name,
        hint: a.unavailable || a.detail,
        run: () => start(w, c, a),
      }));
    },
    dispose: () => {
      if (scenes.get(w) === scene) scenes.delete(w);
    },
  };
}
