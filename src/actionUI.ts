import { v4 as uuid } from "uuid";
import { searchIndex } from "./searchTerms.ts";
import { affected, footprint } from "./areas";
import { searchField } from "./controls";
import { confirmAction } from "./popup";
import { Acting, recipients, matchesIntent } from "./acting";
import { suspendForBoard } from "./boardWorkflow";
import {
  discover,
  execute,
  applyEffect,
  distance,
  turnKey,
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
const scenes = new WeakMap<Workspace, Scene & { acting: Acting }>();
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
  let token = origin && table?.board.find(origin.id);
  if (origin && (!token || token.instance?.id !== origin.instance?.id)) return;
  const acting =
    w.referee && scene && board
      ? scene.acting.resolve(event, board.tokens, (t) =>
          canAct(w, w.pages.get(t.instance?.id ?? t.target?.objectId ?? "")),
        )
      : undefined;
  if (!page && !token && w.referee) token = acting;
  const actor =
    page ??
    w.pages.get(
      token?.instance?.id ??
        token?.target?.objectId ??
        (!w.referee ? w.activePC : undefined) ??
        "",
    );
  if (!actor || !canAct(w, actor)) return;
  if (!token) {
    // A definition sheet must never pick a random instance of its source.
    const possible =
      board?.tokens.filter(
        (t) => !t.instance && t.target?.objectId === actor.id,
      ) ?? [];
    token =
      possible.find((t) => t.id === acting?.id) ??
      possible.find((t) => t.id === event?.current) ??
      (possible.length === 1 ? possible[0] : undefined);
  }
  if (
    token &&
    token.target?.objectId !== actor.id &&
    token.instance?.id !== actor.id
  )
    return;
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
  d.ariaLabel = title;
  d.onkeydown = (event) => event.stopPropagation();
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
function perform(w: Workspace, req: RequestAction, report = notify) {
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
    if (req.targets.some((id) => !scene?.table.board.find(id)))
      throw Error("Recipient unavailable. Change the target.");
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
    // Do not make an already submitted action retryable when only the
    // personal history write failed (for example, a full browser quota).
    try {
      const s = settings(w, c);
      s.recent = [
        req.action,
        ...s.recent.filter((k) => k !== req.action),
      ].slice(0, 6);
      save(w, c, s);
    } catch {
      notify("Action submitted. Recent actions could not be saved.");
    }
    return true;
  } catch (e) {
    report((e as Error).message);
    return false;
  }
}
export function setupActions(w: Workspace) {
  window.addEventListener("action-follow", async (event) => {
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
          !(await confirmAction(
            "Roll again for " +
              rollAudience() +
              "? This spends any required resources again.",
          ))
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
      !(await confirmAction("Apply this missed attack anyway?"))
    )
      return;
    try {
      approveEffect(entry, target, !!half, () => {
        const scene = scenes.get(w),
          t = scene?.table.board.find(target),
          page = w.pages.get(t?.instance?.id ?? t?.target?.objectId ?? "");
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
  const summary = el(body, "div");
  summary.className = "playRecipients";
  const detail = el(body, "small");
  let reviewedRange: string | undefined;
  function refreshRecipients() {
    summary.replaceChildren();
    for (const token of targets) {
      summary.append(face(w, { token }));
      el(summary, "strong", token.name);
    }
    if (!["none", "self"].includes(a.target)) {
      button(
        summary,
        a.target === "area"
          ? "Move area"
          : targets.length
            ? "Change target"
            : "Choose target",
        () => {
          aim(w, c, a, targets, (next, pt) => {
            targets = next;
            point = pt;
            refreshRecipients();
            update();
          });
        },
      );
      if (a.target === "optional" && targets.length)
        button(summary, "Remove", () => {
          targets = [];
          refreshRecipients();
          update();
        });
    }
    reviewedRange = rangeWarning(c, a, targets);
    detail.textContent = [a.detail, a.warning, reviewedRange, rollAudience()]
      .filter(Boolean)
      .join(" · ");
  }
  refreshRecipients();
  if (a.description) {
    const description = el(body, "details");
    el(description, "summary", "Description");
    el(description, "p", a.description);
  }
  function choose(name: string, options: [string, string][]) {
    const label = el(body, "label", name),
      select = el(label, "select");
    for (const [value, text] of options) select.add(new Option(text, value));
    return select;
  }
  const extra = el(body, "details");
  el(extra, "summary", "Roll options");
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
  extra.append(mode.parentElement!, modifier.parentElement!);
  if (trained) extra.append(trained.parentElement!);
  body.append(extra);
  const info = el(body, "small");
  info.setAttribute("aria-live", "polite");
  const options = (): Config => ({
    mode: Number(mode.value),
    modifier: Number(modifier.value),
    ability: ability?.value,
    level: slot ? Number(slot.value) : undefined,
    untrained: trained?.value === "no",
  });
  function submit(config: Config) {
    if (!d.open) return;
    const scene = scenes.get(w);
    const current = c.token && scene?.table.board.find(c.token.id);
    if (a.area && turnKey(c) !== turnKey({ ...c, event: scene?.combat() })) {
      info.textContent = "Turn changed. Reopen the spell to aim again.";
      return;
    }
    if (
      c.token &&
      (!current || c.token.instance?.id !== current.instance?.id)
    ) {
      info.textContent = "Actor changed. Reopen the action.";
      return;
    }
    if (
      a.target !== "self" &&
      targets.some((t) => {
        const current = scene?.table.board.find(t.id);
        return (
          !current ||
          current.target?.objectId !== t.target?.objectId ||
          current.instance?.id !== t.instance?.id
        );
      })
    ) {
      info.textContent = "Recipient changed. Choose a new target.";
      return;
    }
    const board = scene?.table.board.data;
    if (board && c.board?.id === board.id && targets.length) {
      const fresh =
        a.target === "area" && point
          ? affected(board, a.area!, point, current)
          : targets.map((t) => scene!.table.board.find(t.id)!);
      if (!fresh.length) {
        info.textContent = "The area is empty. Move it before continuing.";
        return;
      }
      if (
        fresh.length !== targets.length ||
        fresh.some((t, i) => t.id !== targets[i].id) ||
        rangeWarning({ ...c, token: current, board }, a, fresh) !==
          reviewedRange
      ) {
        c = { ...c, token: current, board };
        targets = fresh;
        refreshRecipients();
        info.textContent =
          "Positions changed. Review recipients and range before continuing.";
        return;
      }
    }
    if (
      perform(w, request(c, a, targets, config, point), (message) => {
        info.textContent = message;
      })
    )
      d.close();
  }
  const run = button(body, actionLabel(a), () => {
    if (!run.disabled) submit(options());
  });
  run.className = "accent";
  modifier.onkeydown = (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      run.click();
    }
  };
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
    submit({ manual: true });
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
    ...(a.area ? { castId: uuid(), turn: turnKey(c) } : {}),
  };
}
function rangeWarning(c: Context, a: PlayAction, targets: Token[]) {
  const out = targets.find((t) => outOfRange(c, a, t));
  if (!out || !c.board || !c.token) return;
  return (
    "Outside range · " +
    Number(distance(c.board, c.token, out).toFixed(1)) +
    " squares away · Range " +
    a.range
  );
}
function start(
  w: Workspace,
  c: Context,
  a: PlayAction,
  target?: Token,
  force = shift,
  onReady?: () => void,
  explicit?: Token[],
) {
  if (a.unavailable) return notify(a.unavailable);
  if (a.area && c.event) c = { ...c, event: { ...c.event } };
  const finish = (ts: Token[], point?: Point) => {
    onReady?.();
    if (
      force ||
      shift ||
      a.levels ||
      a.weapon ||
      a.abilities ||
      a.warning ||
      (a.target !== "self" && ts.length)
    )
      configure(w, c, a, ts, point);
    else perform(w, request(c, a, ts, {}, point));
  };
  const seeds = recipients(
    a.target,
    c.token,
    scenes.get(w)?.table.group ?? [],
    target,
    explicit,
  );
  if (
    a.target !== "multiple" &&
    a.target !== "area" &&
    (a.target !== "single" || seeds.length)
  )
    return finish(seeds);
  aim(w, c, a, seeds, finish);
}

function aim(
  w: Workspace,
  c: Context,
  a: PlayAction,
  seeds: Token[],
  finish: (ts: Token[], point?: Point) => void,
) {
  if (!c.board && !scenes.has(w))
    window.dispatchEvent(new Event("action-board"));
  const scene = scenes.get(w);
  if (!scene || (c.board && c.board.id !== scene.table.board.data.id))
    return notify("Open the original scene to choose recipients.");
  if (!c.board) {
    const next = context(w, w.pages.get(c.actor.id));
    if (!next?.board) return notify("Character unavailable.");
    Object.assign(c, next);
  }
  const { table, shell } = scene;
  const caster = () => (c.token ? table.board.find(c.token.id) : undefined);
  if (a.area?.origin === "caster" && !caster())
    return notify("Choose the caster’s token on this board first.");
  table.stopAim();
  table.cancel();
  const restore = suspendForBoard();
  const selection = new Set(table.selection);
  const chosen = new Set(seeds.map((t) => t.id));
  const multi = a.target === "multiple";
  const area = a.target === "area" && !!a.area;
  const directional = a.area?.origin === "caster" && a.area.shape !== "circle";
  const origin = caster() ?? table.center;
  if (area)
    table.pointer = {
      x: origin.x + (directional ? table.board.data.grid.step : 0),
      y: origin.y,
    };
  const strip = el(shell.querySelector<HTMLElement>(".playfield")!, "div");
  strip.className = "aimStrip panel";
  strip.append(face(w, { token: c.token, page: c.actor }));
  el(strip, "strong", (c.token?.name ?? c.actor.title) + " · " + a.name);
  const status = el(strip, "span");
  status.setAttribute("aria-live", "polite");
  const list = el(strip, "select");
  list.ariaLabel = directional
    ? "Aim toward token"
    : area
      ? "Center on token"
      : "Choose target";
  function draw() {
    const tokens = table.board.data.tokens;
    list.replaceChildren(
      new Option(
        directional ? "Aim toward…" : area ? "Center on…" : "Choose token…",
        "",
      ),
    );
    for (const t of tokens)
      list.add(
        new Option((multi && chosen.has(t.id) ? "✓ " : "") + t.name, t.id),
      );
    status.textContent =
      multi && chosen.size
        ? tokens
            .filter((t) => chosen.has(t.id))
            .map((t) => t.name)
            .join(", ")
        : area
          ? "Arrows to aim · Enter to review"
          : "Select " + (multi ? "recipients" : "recipient");
    status.title = status.textContent;
    table.invalidate();
  }
  if (multi)
    button(strip, "Continue", () => {
      const ts = table.board.data.tokens.filter((t) => chosen.has(t.id));
      if (!ts.length) return notify("Choose at least one recipient.");
      if (ts.length !== chosen.size) {
        for (const id of chosen) if (!table.board.find(id)) chosen.delete(id);
        draw();
        return notify("Recipients changed. Review your choices.");
      }
      table.stopAim();
      finish(ts);
    });
  button(strip, "Cancel", () => table.stopAim());
  table.aim = {
    chosen,
    hint: a.area
      ? a.name + " · " + a.area.size * 5 + " ft " + a.area.shape
      : a.name + (a.range ? " · " + a.range + " squares" : ""),
    valid: area ? undefined : (t) => !outOfRange(c, a, t),
    footprint: a.area
      ? (pt) => {
          const f = footprint(table.board.data, a.area!, pt, caster());
          const hits = f ? table.board.data.tokens.filter(f.contains) : [];
          const actor = caster();
          const distance =
            actor && a.area?.origin === "point"
              ? Math.round(
                  (Math.hypot(actor.x - pt.x, actor.y - pt.y) * 5) /
                    table.board.data.grid.step,
                ) + " ft · "
              : "";
          const text =
            distance +
            (hits.length
              ? hits.map((t) => t.name).join(", ")
              : "No recipients");
          if (status.textContent !== text)
            status.textContent = status.title = text;
          return f;
        }
      : undefined,
    keyboard: area
      ? (e) => {
          const pt = table.pointer;
          if (!pt) return;
          if (e.key === "Enter") {
            e.preventDefault();
            table.aim?.click(pt, undefined, false);
            return;
          }
          if (!e.key.startsWith("Arrow")) return;
          e.preventDefault();
          const step = table.board.data.grid.step / (e.shiftKey ? 4 : 1);
          table.pointer = {
            x:
              pt.x +
              step *
                (Number(e.key === "ArrowRight") -
                  Number(e.key === "ArrowLeft")),
            y:
              pt.y +
              step *
                (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")),
          };
          table.invalidate();
        }
      : undefined,
    cancel: () => {
      strip.remove();
      table.selection = new Set(
        [...selection].filter((id) => table.board.find(id)),
      );
      restore();
    },
    click: (point, t) => {
      if (area) {
        const ts = affected(table.board.data, a.area!, point, caster());
        if (!ts.length) return notify("No recipients in area.");
        table.stopAim();
        finish(ts, point);
      } else if (t) {
        if (multi) {
          if (!chosen.delete(t.id)) chosen.add(t.id);
          draw();
        } else {
          table.stopAim();
          finish([t]);
        }
      }
    },
  };
  list.onchange = () => {
    const t = table.board.find(list.value);
    if (t) table.aim?.click({ x: t.x, y: t.y }, t, false);
    list.value = "";
  };
  if (area) {
    strip.title =
      "Move pointer or use arrow keys. Shift for fine adjustments. Enter to review, Escape to cancel.";
    button(strip, "Review", () => {
      if (table.pointer) table.aim?.click(table.pointer, undefined, false);
    });
  }
  shell.focus();
  draw();
}
const verbs = {
  attack: "Attack",
  cast: "Cast spell",
  use: "Use item",
  ability: "Abilities",
};
function actionLabel(a: PlayAction) {
  const title = {
    attack: "Attack with ",
    cast: "Cast ",
    use: "Use ",
    ability: "",
  };
  return (a.intent ? title[a.intent] : "") + a.name;
}
function picker(
  w: Workspace,
  c: Context,
  target?: Token,
  filter = "",
  intent?: PlayAction["intent"],
  entryId?: string,
) {
  const all = discover(c).filter((a) => matchesIntent(a, intent, entryId));
  if (!all.length) {
    notify("No actions available for this character.");
    return;
  }
  const data = settings(w, c);
  const label = intent ? verbs[intent] : "Actions";
  const d = modal(w, c, label);
  const inferred = recipients(
    "single",
    c.token,
    scenes.get(w)?.table.group ?? [],
    target,
  )[0];
  if (inferred) {
    const line = el(d, "div");
    line.className = "playRecipients";
    line.append(
      face(w, { token: inferred }),
      "Directed actions → " + inferred.name,
    );
  }
  const search = searchField(d, "Search " + label.toLowerCase(), draw);
  search.value = filter;
  const option = el(d, "label", "Configure before use");
  const configureFirst = el(option, "input");
  configureFirst.type = "checkbox";
  const list = el(d, "div");
  list.className = "playList";
  let index = 0,
    buttons: HTMLButtonElement[] = [];
  const sort = (a: PlayAction) =>
    a.unavailable
      ? 100
      : inferred && a.target !== "self" && outOfRange(c, a, inferred)
        ? 50
        : data.favorite.includes(a.id)
          ? 0
          : data.recent.includes(a.id)
            ? 1 + data.recent.indexOf(a.id) * 0.1
            : inferred && a.target === "self"
              ? 10
              : 4;
  function draw() {
    list.replaceChildren();
    buttons = [];
    index = 0;
    const groups = new Map<string, HTMLElement>();
    const match = search.value
      .trim()
      .split(/\s+/)
      .map((word) => searchIndex(word, w));
    const whole = searchIndex(search.value, w);
    for (const a of all.slice().sort((a, b) => sort(a) - sort(b))) {
      const text = [a.name, a.source, a.group, a.detail].join(" ");
      if (whole(text) < 0 && !match.every((find) => find(text) >= 0)) continue;
      const key = data.favorite.includes(a.id)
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
        start(w, c, a, target, configureFirst.checked || shift, () =>
          d.close(),
        );
      });
      b.disabled = !!a.unavailable;
      b.title = a.description || a.name;
      el(
        b,
        "small",
        [
          a.detail,
          a.unavailable || a.warning,
          inferred &&
            a.target !== "self" &&
            a.target !== "area" &&
            rangeWarning(c, a, [inferred]),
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
  else picker(w, c, undefined, entryId ? "" : filter, undefined, entryId);
}
export function installActions(w: Workspace, scene: Scene) {
  const acting = new Acting();
  scenes.set(w, { ...scene, acting });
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
      (isType(
        w.pages.get(t.instance?.id ?? t.target?.objectId ?? "")?.typeId ?? "",
        "core.pc",
      )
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
  function eligible(token: Token) {
    const current = table.board.find(token.id);
    return (
      w.referee &&
      !!current &&
      current.instance?.id === token.instance?.id &&
      current.target?.objectId === token.target?.objectId &&
      canAct(
        w,
        w.pages.get(current.instance?.id ?? current.target?.objectId ?? ""),
      )
    );
  }
  function actAs(token: Token) {
    if (!eligible(token)) return;
    if (actor()?.token?.id === token.id && !acting.override()) return;
    acting.toggle(token);
    scene.render();
    table.invalidate();
  }
  function switchActor(t: Token): Action[] {
    if (!eligible(t) || (!acting.override() && table.acting === t.id))
      return [];
    const release = acting.override() === t.id;
    return [
      {
        id: "play." + (release ? "release" : "act") + "." + t.id,
        label: (release ? "Stop acting as " : "Act as ") + t.name,
        keywords: ["actor", "assume", "play as"],
        contextLabel: t.name,
        rank: table.selection.has(t.id) ? 1 : release ? 2 : 3,
        priority: 2,
        token: t,
        permitted: () =>
          eligible(t) && (acting.override() === t.id) === release,
        run: () => actAs(t),
      },
    ];
  }

  function operation(
    c: Context,
    a: PlayAction,
    data: ReturnType<typeof settings>,
    subject?: Token,
  ): Action {
    const targets = recipients(a.target, c.token, table.group, subject);
    const directed = targets.length > 0 && a.target !== "self";
    const who = c.token?.name ?? c.actor.title;
    const order = data.recent.indexOf(a.id);
    const warning =
      rangeWarning(c, a, targets) ??
      (a.levels?.length && !a.levels.some((level) => level.remaining)
        ? "No spell slots remaining"
        : undefined);
    return {
      id: JSON.stringify([
        "play",
        c.actor.id,
        c.token?.id,
        a.id,
        ...targets.map((t) => t.id),
      ]),
      label: actionLabel(a),
      keywords: [a.group, a.source ?? "", a.intent ? verbs[a.intent] : ""],
      contextLabel:
        who + (directed ? " → " + targets.map((t) => t.name).join(", ") : ""),
      hint: [a.detail, a.warning].filter(Boolean).join(" · "),
      disabled: a.unavailable,
      warning,
      priority:
        (data.favorite.includes(a.id) ? 20 : 0) +
        (order >= 0 ? 10 - order : 0) +
        (a.id === data.default ? 1 : 0),
      rank: directed ? 0 : 2,
      token: c.token,
      page: c.actor,
      run: () => start(w, c, a, subject, shift, undefined, targets),
    };
  }

  function menu(t?: Token): Action[] {
    const c = actor() ?? (t ? context(w, undefined, t) : undefined);
    const entries = t ? switchActor(t) : [];
    if (!c) return entries;
    const subject = t && t.id !== c.token?.id ? t : undefined;
    const all = discover(c);
    if (!all.length) return entries;
    const data = settings(w, c);
    const label = c.token?.name ?? c.actor.title;
    for (const intent of Object.keys(verbs) as (keyof typeof verbs)[]) {
      const matching = all.filter((a) => matchesIntent(a, intent));
      if (!matching.length) continue;
      const choices = matching
        .map((a) => operation(c, a, data, subject))
        .filter((cmd) => !cmd.disabled && !cmd.warning)
        .sort(
          (a, b) =>
            (a.rank ?? 0) - (b.rank ?? 0) ||
            (b.priority ?? 0) - (a.priority ?? 0),
        );
      const browse: Action = {
        id: JSON.stringify([
          "catalog",
          c.token?.id ?? c.actor.id,
          intent,
          subject?.id,
        ]),
        label: verbs[intent],
        contextLabel: label,
        priority: choices.length && intent !== "ability" ? 3 : -1,
        rank: 2,
        run: () => picker(w, c, subject, "", intent),
      };
      if (choices.length === 1 && matching.length === 1) {
        entries.push({
          ...choices[0],
          priority: browse.priority,
        });
      } else {
        if (choices.length)
          browse.children = [
            ...choices
              .slice(0, 5)
              .map((choice, i) => ({ ...choice, priority: 6 - i })),
            {
              ...browse,
              label: "All " + matching[0].group.toLowerCase() + "…",
              priority: 0,
            },
          ];
        entries.push(browse);
      }
    }
    entries.push({
      id: JSON.stringify(["catalog", c.token?.id ?? c.actor.id, subject?.id]),
      label: "Actions",
      primary: true,
      contextLabel: label,
      rank: 2,
      run: () => picker(w, c, subject),
    });
    return entries;
  }
  return {
    actor,
    actAs,
    menu,
    commands: (): Action[] => {
      const c = actor();
      const commands = table.board.data.tokens.flatMap(switchActor);
      if (c) {
        const data = settings(w, c);
        commands.push(...discover(c).map((a) => operation(c, a, data)));
        if (table.selection.size !== 1) commands.push(...menu());
      }
      return commands;
    },
    dispose: () => {
      if (scenes.get(w)?.acting === acting) scenes.delete(w);
    },
  };
}
