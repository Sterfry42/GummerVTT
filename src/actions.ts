import { footprint, affected, type Area } from "./areas.ts";
import { packages, types, type Page } from "./packages/registry.ts";
import { rollMode } from "./dice.ts";
import type { Token, BoardData, Point } from "./model.ts";
import type { Combat } from "./events.ts";
export type Context = {
  actor: Page;
  token?: Token;
  board?: BoardData;
  event?: Combat;
  read: (id: string) => Page | undefined;
  resolveTarget?: (id: string) => Page | undefined;
  enabled: (id: string) => boolean;
};
export type Config = {
  mode?: number;
  level?: number;
  ability?: string;
  manual?: boolean;
  untrained?: boolean;
  modifier?: number;
};
export type RequestAction = {
  actor: string;
  token?: string;
  board?: string;
  action: string;
  targets: string[];
  point?: Point;
  castId?: string;
  turn?: string;
  config: Config;
};
export type Step = {
  effect?: string;
  label: string;
  expr: string;
  role: "attack" | "damage" | "healing" | "check";
};
export type PlayAction = {
  id: string;
  name: string;
  group: string;
  description?: string;
  detail?: string;
  source?: string;
  entryId?: string;
  intent?: "attack" | "cast" | "use" | "ability";
  target: "none" | "self" | "single" | "multiple" | "area" | "optional";
  radius?: number;
  area?: Area;
  range?: number;
  melee?: boolean;
  response?: { id: string; label: string };
  unavailable?: string;
  warning?: string;
  levels?: { value: number; remaining: number }[];
  abilities?: string[];
  weapon?: boolean;
  plan: (options: Config) => {
    steps: Step[];
    note?: string;
    consume?: () => void;
  };
};
export type Provider = (context: Context) => PlayAction[];
export type ResultLine = Step & { roll: ReturnType<typeof rollMode> };
export type Card = {
  deferredDamage?: Step[];
  flare?: { board: string; vertices: Point[] };
  response?: PlayAction["response"];
  request: RequestAction;
  name: string;
  group: string;
  note?: string;
  lines: ResultLine[];
  targets: {
    id: string;
    name: string;
    page?: string;
    instance?: string;
    verdict?: string;
    applied?: number;
  }[];
};
export function discover(ctx: Context) {
  const list: PlayAction[] = [];
  for (const p of packages.values())
    if (p.actions && ctx.enabled(p.id)) {
      for (const a of p.actions(ctx))
        list.push({ ...a, id: p.id + ":" + a.id });
    }
  return list;
}
export function distance(board: BoardData, a: Token, b: Token) {
  return Math.max(
    0,
    Math.hypot(a.x - b.x, a.y - b.y) / board.grid.step -
      (a.size + b.size) / 2 +
      1,
  );
}
export function turnKey(ctx: Context) {
  const e = ctx.event;
  return e ? [e.id, e.phase, e.round, e.current].join(":") : "";
}
export function inArea(board: BoardData, point: Point, radius: number) {
  return board.tokens.filter(
    (t) => Math.hypot(t.x - point.x, t.y - point.y) <= radius * board.grid.step,
  );
}
export function execute(
  ctx: Context,
  req: RequestAction,
  random = Math.random,
) {
  const a = discover(ctx).find((a) => a.id === req.action);
  if (!a || a.unavailable)
    throw Error(a?.unavailable || "Action no longer available");
  const c = req.config;
  if (
    !c ||
    typeof c !== "object" ||
    (c.manual !== undefined && typeof c.manual !== "boolean") ||
    (c.untrained !== undefined && typeof c.untrained !== "boolean") ||
    Array.isArray(c) ||
    ![0, 1, -1].includes(c.mode ?? 0) ||
    !Number.isSafeInteger(c.modifier ?? 0) ||
    Math.abs(c.modifier ?? 0) > 999 ||
    (c.ability !== undefined && !a.abilities?.includes(c.ability)) ||
    (c.level !== undefined && !a.levels?.some((l) => l.value === c.level))
  )
    throw Error("Invalid action settings");
  if (
    !Array.isArray(req.targets) ||
    new Set(req.targets).size !== req.targets.length ||
    req.targets.length > 100
  )
    throw Error("Invalid targets");
  let ids = a.target === "none" ? [] : req.targets;
  if (a.target === "self") ids = ctx.token ? [ctx.token.id] : [];
  if (a.target === "area") {
    if (req.turn !== undefined && req.turn !== turnKey(ctx))
      throw Error("Turn changed. Aim again.");
    if (
      !ctx.board ||
      !req.point ||
      ![req.point.x, req.point.y].every(Number.isFinite)
    )
      throw Error("Choose an area");
    ids = (
      a.area
        ? affected(ctx.board, a.area, req.point, ctx.token)
        : inArea(ctx.board, req.point, a.radius!)
    ).map((t) => t.id);
    if (
      req.castId &&
      (ids.length !== req.targets.length ||
        ids.some((id) => !req.targets.includes(id)))
    )
      throw Error("Area changed. Aim again.");
  }
  if (
    (a.target === "optional" && ids.length > 1) ||
    (a.target === "single" && ids.length !== 1) ||
    (["multiple", "area"].includes(a.target) && !ids.length) ||
    ids.length > 100
  )
    throw Error("Choose valid targets");
  const targets = ids.map((id) => {
    const t = ctx.board?.tokens.find((t) => t.id === id);
    if (!t) throw Error("Target unavailable");
    return t;
  });
  const plan = c.manual ? { steps: [], note: a.description } : a.plan(c);
  const rule = packages.get(a.id.split(":")[0]);
  const resolve = (s: Step) => ({
    ...s,
    roll: rollMode(
      s.expr,
      s.role === "attack" || s.role === "check" ? c.mode : 0,
      random,
    ),
  });
  // Only gate damage when one attack governs the whole roll. An absent
  // verdict, an empty selection or even one possible hit keeps damage live.
  const attacks = plan.steps.filter((s) => s.role === "attack");
  const conditional =
    attacks.length === 1 &&
    targets.length > 0 &&
    rule?.misses &&
    plan.steps.some((s) => s.role === "damage");
  const attack = conditional ? resolve(attacks[0]) : undefined;
  const early = attack && targets.map((t) => rule?.verdict?.([attack], t, ctx));
  const missed = early?.every((v) => rule?.misses?.(v));
  const deferredDamage = missed
    ? plan.steps.filter((s) => s.role === "damage")
    : undefined;
  const lines = plan.steps
    .filter((s) => !missed || s.role !== "damage")
    .map((s) => (attack && s === attacks[0] ? attack : resolve(s)));
  const notes = [plan.note, a.warning];
  if (
    a.range &&
    ctx.token &&
    ctx.board &&
    targets.some((t) => distance(ctx.board!, ctx.token!, t) > a.range!)
  )
    notes.push("Check range");
  const card: Card = {
    deferredDamage,

    response: a.response && {
      ...a.response,
      id: rule!.id + ":" + a.response.id,
    },
    request: {
      actor: ctx.actor.id,
      board: ctx.board?.id,
      token: ctx.token?.id,
      action: a.id,
      config: {
        mode: c.mode,
        ability: c.ability,
        level: c.level,
        manual: c.manual === true,
        untrained: c.untrained === true,
        modifier: c.modifier,
      },
      targets: ids,
      point:
        req.point && a.target === "area"
          ? { x: req.point.x, y: req.point.y }
          : undefined,
    },
    name: a.name,
    group: a.group,
    note: (
      notes.filter(Boolean).join(" · ") || (!lines.length ? a.description : "")
    )?.slice(0, 1800),
    lines,
    targets: targets.map((t, i) => ({
      id: t.id,
      name: t.name,
      page: t.target?.objectId,
      instance: t.instance?.id,
      verdict: early ? early[i] : rule?.verdict?.(lines, t, ctx),
    })),
  };
  if (
    a.area?.shape === "cone" &&
    ctx.board &&
    card.request.point &&
    lines.some((line) => line.effect === "fire")
  ) {
    const shape = footprint(ctx.board, a.area, card.request.point, ctx.token);
    if (shape) card.flare = { board: ctx.board.id, vertices: shape.vertices };
  }
  plan.consume?.();
  return { card, changed: !!plan.consume };
}
export function rollDeferredDamage(card: Card, random = Math.random) {
  if (!card.deferredDamage?.length) throw Error("No pending damage");
  const lines = card.deferredDamage.map((s) => ({
    ...s,
    roll: rollMode(s.expr, 0, random),
  }));
  card.lines.push(...lines);
  delete card.deferredDamage;
  return lines;
}
export function amount(card: Card) {
  return card.lines.reduce(
    (n, s) =>
      n +
      (s.role === "damage" ? -1 : s.role === "healing" ? 1 : 0) *
        Math.max(0, s.roll.total),
    0,
  );
}
export function applyEffect(card: Card, t: Token, page: Page, half = false) {
  const target = card.targets.find((x) => x.id === t.id);
  if (
    !target ||
    target.applied !== undefined ||
    target.page !== t.target?.objectId ||
    target.instance !== t.instance?.id ||
    (t.target?.objectId !== page.id && t.instance?.id !== page.id)
  )
    throw Error("Effect already applied or target changed");
  const delta = Math.trunc(amount(card) / (half ? 2 : 1)),
    spec = types.get(page.typeId)?.sheet;
  const pair = spec?.health;
  if (!pair || !delta || typeof page.properties[pair[0]] !== "number")
    throw Error("No applicable health change");
  if (spec.adjustHealth) spec.adjustHealth(page, delta);
  else
    page.properties[pair[0]] = Math.max(
      0,
      Math.min(
        Number(page.properties[pair[1]] ?? Infinity),
        Number(page.properties[pair[0]]) + delta,
      ),
    );
  for (const recipient of card.targets)
    if (
      recipient.id === t.id ||
      (!target.instance &&
        !recipient.instance &&
        recipient.page === target.page)
    )
      recipient.applied = delta;
}
