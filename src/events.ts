import { v4 as uuid } from "uuid";
import type { Token } from "./model.ts";
import { roll } from "./dice.ts";

export type Participant = {
  id: string;
  score?: number;
  die?: number;
  bonus?: number;
};
export type TableEvent = {
  id: string;
  board: string;
  revision: number;
  phase: "setup" | "running" | "paused";
  participants: Participant[];
};
export type Combat = TableEvent & {
  kind: "combat";
  round: number;
  current?: string;
};
export type Command = {
  action:
    | "start"
    | "add"
    | "include"
    | "exclude"
    | "remove"
    | "roll"
    | "set"
    | "begin"
    | "next"
    | "previous"
    | "pause"
    | "resume"
    | "end"
    | "up"
    | "down"
    | "fill";
  token?: string;
  score?: number;
  ids?: string[];
  eventId?: string;
  revision?: number;
};

export function initiative(
  token: Token,
  page?: { typeId: string; properties: Record<string, unknown> },
) {
  const fields = token.instance?.properties ?? page?.properties;
  const dex = fields?.["standard.dex"];
  return page?.typeId.startsWith("five.") && typeof dex === "number"
    ? Math.floor((dex - 10) / 2)
    : 0;
}
function requireState(ok: unknown): asserts ok {
  if (!ok)
    throw Error("Combat changed or action unavailable. Check the tracker.");
}
export function reconcile(event: Combat, tokens: Token[]) {
  const valid = new Set(tokens.map((t) => t.id));
  const old = event.participants;
  const next = old.filter((p) => valid.has(p.id));
  if (next.length === old.length) return;
  if (event.current && !valid.has(event.current)) {
    const after = old
      .slice(old.findIndex((p) => p.id === event.current) + 1)
      .find((p) => valid.has(p.id));
    if (!after && next.length) event.round++;
    event.current = (after ?? next[0])?.id;
  }
  event.participants = next;
  event.revision++;
}
export function transition(
  old: Combat | undefined,
  board: string,
  tokens: Token[],
  cmd: Command,
  gm: boolean,
  controls: (token: Token) => boolean,
  getBonus: (token: Token) => number,
): Combat | undefined {
  const token = tokens.find((t) => t.id === cmd.token);
  requireState(
    gm || (token && controls(token) && ["roll", "next"].includes(cmd.action)),
  );
  if (cmd.action === "start") {
    const ids = cmd.ids;
    requireState(
      !old &&
        Array.isArray(ids) &&
        ids.length &&
        new Set(ids).size === ids.length &&
        ids.every((id) => tokens.some((t) => t.id === id)),
    );
    return {
      id: uuid(),
      kind: "combat",
      board,
      phase: "setup",
      revision: 1,
      participants: ids.map((id) => ({ id })),
      round: 1,
    };
  }
  requireState(
    old &&
      old.id === cmd.eventId &&
      (old.revision === cmd.revision || (!gm && cmd.action === "roll")),
  );
  const event = structuredClone(old),
    order = event.participants,
    i = order.findIndex((p) => p.id === cmd.token),
    p = order[i];
  function rollFor(row: Participant) {
    const t = tokens.find((t) => t.id === row.id)!;
    row.die = roll("d20").total;
    row.bonus = getBonus(t);
    row.score = row.die + row.bonus;
  }
  switch (cmd.action) {
    case "end":
      return undefined;
    case "include":
    case "exclude": {
      const ids = cmd.ids;
      requireState(
        Array.isArray(ids) &&
          ids.length &&
          new Set(ids).size === ids.length &&
          ids.every((k) => tokens.some((t) => t.id === k)),
      );
      if (cmd.action === "include") {
        for (const id of ids!)
          if (!order.some((p) => p.id === id)) order.push({ id });
      } else {
        reconcile(
          event,
          tokens.filter((t) => !ids!.includes(t.id)),
        );
        if (!event.participants.length) return;
      }
      break;
    }
    case "add":
      requireState(token && !p);
      order.push({ id: token.id });
      break;
    case "remove":
      requireState(p);
      reconcile(
        event,
        tokens.filter((t) => t.id !== p.id),
      );
      if (!event.participants.length) return undefined;
      break;
    case "roll":
      requireState(p && (gm || p.score === undefined));
      rollFor(p);
      break;
    case "fill":
      for (const row of order) if (row.score === undefined) rollFor(row);
      break;
    case "set":
      requireState(
        p &&
          typeof cmd.score === "number" &&
          Number.isSafeInteger(cmd.score) &&
          Math.abs(cmd.score) <= 999,
      );
      order[i] = { id: p.id, score: cmd.score };
      break;
    case "up":
    case "down": {
      const j = i + (cmd.action === "up" ? -1 : 1);
      requireState(p && order[j]);
      [order[i], order[j]] = [order[j], p];
      break;
    }
    case "begin":
      requireState(event.phase === "setup");
      event.phase = "running";
      event.current = order[0].id;
      break;
    case "pause":
      requireState(event.phase === "running");
      event.phase = "paused";
      break;
    case "resume":
      requireState(event.phase === "paused");
      event.phase = "running";
      break;
    case "next":
    case "previous": {
      requireState(
        event.phase === "running" && (gm || p?.id === event.current),
      );
      const n =
        order.findIndex((p) => p.id === event.current) +
        (cmd.action === "next" ? 1 : -1);
      if (n === order.length) event.round++;
      if (n < 0) {
        requireState(event.round > 1);
        event.round--;
      }
      event.current = order[(n + order.length) % order.length].id;
      break;
    }
    default:
      throw Error("Unknown event command");
  }
  if (event.phase === "setup" && ["roll", "set", "fill"].includes(cmd.action))
    order.sort((a, b) => (b.score ?? -1000) - (a.score ?? -1000));
  event.revision++;
  return event;
}
export function announcement(before?: Combat, after?: Combat) {
  if (!after) return "Combat ended";
  if (!before) return "Roll initiative";
  if (after.phase === "paused" && before.phase !== "paused")
    return "Combat paused";
  if (before.phase === "paused" && after.phase === "running")
    return "Combat resumed";
  if (
    after.round !== before.round ||
    (before.phase === "setup" && after.phase === "running")
  )
    return "Combat · Round " + after.round;
  return "";
}
