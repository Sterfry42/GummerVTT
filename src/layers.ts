import type { Point } from "./model.ts";
export type Wall = { a: Point; b: Point; door?: boolean; open?: boolean };
export type Stroke = {
  id: string;
  owner: string;
  color: string;
  width: number;
  points: Point[];
};
export type Fog = { a: Point; b: Point; reveal: boolean };
export type Layers = {
  walls?: Wall[];
  fog?: Fog[];
  ink?: Stroke[];
  lockedInk?: boolean;
};
export type InkEdit = { add: Stroke } | { remove: string } | { clear: true };
const point = (p: Point) =>
  p && [p.x, p.y].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e7);
export function validStroke(s: Stroke) {
  return (
    s &&
    typeof s.id === "string" &&
    /^[\w-]{1,64}$/.test(s.id) &&
    typeof s.owner === "string" &&
    s.owner.length <= 128 &&
    typeof s.color === "string" &&
    /^#[0-9a-f]{6}$/i.test(s.color) &&
    [2, 5, 10].includes(s.width) &&
    Array.isArray(s.points) &&
    s.points.length > 0 &&
    s.points.length <= 2048 &&
    s.points.every(point)
  );
}
export function validLayers(b: Layers) {
  const { walls = [], fog = [], ink = [] } = b;
  return (
    (b.lockedInk === undefined || typeof b.lockedInk === "boolean") &&
    Array.isArray(walls) &&
    walls.length <= 512 &&
    walls.every(
      (w) =>
        w &&
        point(w.a) &&
        point(w.b) &&
        [w.door, w.open].every(
          (v) => v === undefined || typeof v === "boolean",
        ),
    ) &&
    Array.isArray(fog) &&
    fog.length <= 512 &&
    fog.every(
      (f) => f && point(f.a) && point(f.b) && typeof f.reveal === "boolean",
    ) &&
    Array.isArray(ink) &&
    ink.length <= 1000 &&
    ink.every(validStroke) &&
    ink.reduce((n, s) => n + s.points.length, 0) <= 60000
  );
}
export function editInk(b: Layers, edit: InkEdit, owner: string, gm = false) {
  if (!gm && b.lockedInk) return false;
  let ink = b.ink ?? [];
  if ("add" in edit) {
    const s = edit.add;
    if (!validStroke(s) || ink.some((i) => i.id === s.id)) return false;
    ink = [
      ...ink,
      {
        owner,
        id: s.id,
        color: s.color,
        width: s.width,
        points: s.points.map(({ x, y }) => ({ x, y })),
      },
    ];
    if (!validLayers({ ...b, ink })) return false;
  } else
    ink = ink.filter(
      (s) =>
        (!gm && s.owner !== owner) ||
        ("remove" in edit && edit.remove !== s.id),
    );
  b.ink = ink;
  return true;
}
export function distance(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y,
    t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)),
    );
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t);
}
function ray(p: Point, x: number, y: number, walls: Wall[], limit: number) {
  for (const { a, b, door, open } of walls) {
    if (door && open) continue;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      d = x * dy - y * dx;
    if (!d) continue;
    const t = ((a.x - p.x) * dy - (a.y - p.y) * dx) / d,
      u = ((a.x - p.x) * y - (a.y - p.y) * x) / d;
    if (t > 1e-8 && t < limit && u >= 0 && u <= 1) limit = t;
  }
  return limit;
}
export function inSight(b: Layers, eyes: Point[], p: Point) {
  let hidden = false;
  for (const f of b.fog ?? [])
    if (
      (p.x - f.a.x) * (p.x - f.b.x) <= 0 &&
      (p.y - f.a.y) * (p.y - f.b.y) <= 0
    )
      hidden = !f.reveal;
  return (
    !hidden &&
    (!b.walls?.some((w) => !(w.door && w.open)) ||
      eyes.some((o) => ray(o, p.x - o.x, p.y - o.y, b.walls!, 1) >= 1))
  );
}
// Cast on both sides of every corner to retain narrow openings.
export function sightPolygon(p: Point, walls: Wall[], radius: number) {
  const angles = Array.from(
    { length: 16 },
    (_, i) => (i * Math.PI) / 8 - Math.PI,
  );
  for (const w of walls)
    for (const q of [w.a, w.b]) {
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      angles.push(a - 1e-7, a, a + 1e-7);
    }
  return angles
    .sort((a, b) => a - b)
    .map((a) => {
      const x = Math.cos(a),
        y = Math.sin(a),
        t = ray(p, x, y, walls, radius);
      return { x: p.x + x * t, y: p.y + y * t };
    });
}
