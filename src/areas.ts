import type { BoardData, Point, Token } from "./model.ts";

// Dimensions are grid squares. Templates use world coordinates even on an
// unsnapped board. A token's center, including the boundary, determines a hit.
export type Area = {
  shape: "cone" | "line" | "cube" | "square" | "circle";
  size: number;
  width?: number;
  angle?: number;
  origin: "caster" | "point";
};
export function footprint(
  board: BoardData,
  area: Area,
  point: Point,
  caster?: Token,
) {
  const step = board.grid.step;
  const size = area.size * step;
  const origin = area.origin === "caster" ? caster : point;
  if (
    !origin ||
    !(size > 0) ||
    !Number.isFinite(size) ||
    ![point.x, point.y].every(Number.isFinite)
  )
    return;
  const directional = area.origin === "caster" && area.shape !== "circle";
  const angle = directional
    ? Math.atan2(point.y - origin.y, point.x - origin.x)
    : 0;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const cone = area.shape === "cone",
    circle = area.shape === "circle";
  const end = circle ? size : directional ? size : size / 2;
  const start = directional ? 0 : -size / 2;
  const half = cone
    ? area.angle
      ? size * Math.tan((area.angle * Math.PI) / 360)
      : size / 2
    : area.shape === "line"
      ? ((area.width ?? 1) * step) / 2
      : size / 2;
  const world = (x: number, y: number) => ({
    x: origin.x + cos * x - sin * y,
    y: origin.y + sin * x + cos * y,
  });
  const vertices = circle
    ? []
    : [
        world(start, cone ? 0 : -half),
        world(end, -half),
        world(end, half),
        ...(cone ? [] : [world(start, half)]),
      ];
  function contains(t: Token) {
    if (directional && t.id === caster?.id) return false;
    const dx = t.x - origin!.x,
      dy = t.y - origin!.y;
    if (circle) return Math.hypot(dx, dy) <= size + 1e-6;
    const along = cos * dx + sin * dy,
      across = Math.abs(cos * dy - sin * dx);
    return (
      along >= start - 1e-6 &&
      along <= end + 1e-6 &&
      across <= (cone ? (half * along) / size : half) + 1e-6
    );
  }
  return {
    origin,
    vertices,
    radius: circle ? size : 0,
    contains,
    tip: world(end, 0),
  };
}
export function affected(
  board: BoardData,
  area: Area,
  point: Point,
  caster?: Token,
) {
  const f = footprint(board, area, point, caster);
  return f ? board.tokens.filter(f.contains) : [];
}
