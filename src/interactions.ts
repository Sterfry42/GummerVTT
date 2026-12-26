import type { Token, Point } from "./model.ts";
export function boxSelection(
  tokens: Token[],
  a: Point,
  b: Point,
  step: number,
  initial: Iterable<string> = [],
) {
  const result = new Set(initial);
  for (const t of tokens) {
    const x = Math.max(Math.min(a.x, b.x) - t.x, 0, t.x - Math.max(a.x, b.x)),
      y = Math.max(Math.min(a.y, b.y) - t.y, 0, t.y - Math.max(a.y, b.y));
    if (Math.hypot(x, y) <= step * t.size * 0.455) result.add(t.id);
  }
  return result;
}
export function focusFrame(
  tokens: Token[],
  step: number,
  width: number,
  height: number,
  zoom: number,
  keep = false,
) {
  const bounds = (axis: "x" | "y") => {
    const lo = Math.min(...tokens.map((t) => t[axis] - (t.size * step) / 2)),
      hi = Math.max(...tokens.map((t) => t[axis] + (t.size * step) / 2));
    return { center: (hi + lo) / 2, size: hi - lo };
  };
  const x = bounds("x"),
    y = bounds("y");
  const fit = Math.min((width * 0.8) / x.size, (height * 0.8) / y.size);
  const min = 64 / (step * 0.91 * Math.min(...tokens.map((t) => t.size)));
  return {
    x: x.center,
    y: y.center,
    zoom: keep
      ? zoom
      : Math.min(
          8,
          Math.max(
            0.1,
            tokens.length === 1
              ? Math.max(zoom, min)
              : Math.min(fit, Math.max(zoom, min)),
          ),
        ),
  };
}
export function translate(
  tokens: Token[],
  dx: number,
  dy: number,
  canMove: (t: Token) => boolean,
) {
  if (
    !tokens.length ||
    !tokens.every(
      (t) =>
        canMove(t) &&
        [t.x + dx, t.y + dy].every(
          (n) => Number.isFinite(n) && Math.abs(n) <= 1e7,
        ),
    )
  )
    return false;
  for (const t of tokens) {
    t.x += dx;
    t.y += dy;
  }
  return true;
}
