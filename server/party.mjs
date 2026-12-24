import { randomUUID } from "node:crypto";
import { check, access } from "./world.mjs";
const pc = (p) => ["core.pc", "five.pc"].includes(p.typeId);
const owned = (w, p) =>
  w.acl.some((a) => a.page === p.id && a.right === "owner");
export function choices(w, u) {
  if (u.role !== "player") return {};
  return {
    available: w.pages
      .filter((p) => pc(p) && !owned(w, p))
      .map(({ id, title }) => ({ id, title })),
    active: w.activePC?.[u.id],
  };
}
export function party(w, u, m) {
  if (m.op === "present") {
    check(u.role === "gm" && w.boards.some(([id]) => id === m.board));
    w.present = m.board;
    w.spawn = {
      x: Number.isFinite(m.x) && Math.abs(m.x) < 1e6 ? m.x : 0,
      y: Number.isFinite(m.y) && Math.abs(m.y) < 1e6 ? m.y : 0,
    };
  } else {
    const p = w.pages.find((p) => p.id === m.page);
    check(u.role === "player" && p && pc(p));
    if (m.op === "claim") {
      check(!owned(w, p), "Someone already claimed this character.");
      w.acl = w.acl.filter((a) => a.page !== p.id || a.user !== u.id);
      w.acl.push({ user: u.id, page: p.id, right: "owner" });
    }
    check(access(w, u, p) === "owner");
    (w.activePC ??= {})[u.id] = p.id;
  }
  w.revision++;
}
export function placeParty(w, users) {
  const b = w.boards.find(([id]) => id === w.present)?.[1];
  for (const u of users) {
    const id = w.activePC?.[u.id];
    if (!id) continue;
    const p = w.pages.find((p) => p.id === id);
    if (!p || !pc(p) || u.role !== "player" || access(w, u, p) !== "owner") {
      delete w.activePC[u.id];
      continue;
    }
    if (
      !b ||
      access(
        w,
        u,
        w.pages.find((q) => q.boardId === b.id),
      ) === "none" ||
      b.tokens.some((t) => t.target?.objectId === id)
    )
      continue;
    const { step, offsetX, offsetY } = b.grid;
    const align = (v, o) => o + (Math.floor((v - o) / step) + 0.5) * step;
    let x = align(w.spawn.x, offsetX),
      y = align(w.spawn.y, offsetY);
    for (
      let i = 0;
      i <= b.tokens.length && b.tokens.some((t) => t.x === x && t.y === y);
      i++
    )
      x += step;
    b.tokens.push({
      id: randomUUID(),
      target: { objectId: id },
      name: p.title.slice(0, 60),
      color: /^#[a-f0-9]{6}$/i.test(p.tokenStyle?.color)
        ? p.tokenStyle.color
        : "#6de4bc",
      art: p.tokenStyle?.art ?? "",
      size: 1,
      x,
      y,
    });
    b.versionCounter = (b.versionCounter ?? 0) + 1;
  }
}
