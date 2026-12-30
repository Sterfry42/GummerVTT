import type { ResultLine } from "./actions.ts";

export type Die = { value: number; sides: number; effect?: string };

// Presentation only. Keep each component and its modifier intact in chat.
export function throwsFor(lines: ResultLine[]) {
  const groups: Die[][] = [];
  let damage = false;
  for (const line of lines) {
    const sides = Number(/d(\d+)/i.exec(line.roll.label)?.[1] || 20);
    if (!damage || line.role !== "damage") groups.push([]);
    damage = line.role === "damage";
    for (const value of line.roll.values)
      groups.at(-1)!.push({ value, sides, effect: line.effect });
  }
  return groups;
}

// A short plume drawn behind the die, also used inside the clipped template.
export function flame(
  c: CanvasRenderingContext2D,
  size: number,
  phase: number,
) {
  c.save();
  c.scale(size, size);
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.23,
      wind = Math.sin(phase + i * 4) * 0.24;
    const height = 1.75 - Math.abs(x) + 0.36 * Math.sin(phase * 1.6 + i);
    const glow = c.createLinearGradient(0, 0.2, 0, -height);
    glow.addColorStop(0, "#fff5a0");
    glow.addColorStop(0.46, "#ff9a16ed");
    glow.addColorStop(1, "#ff31003b");
    c.fillStyle = glow;
    c.beginPath();
    c.moveTo(x - 0.3, 0.12);
    c.bezierCurveTo(x - 0.55, -0.68, x + wind, -0.8, x - wind, -height);
    c.bezierCurveTo(x + 0.1, -0.85, x + 0.64, -0.51, x + 0.27, 0.15);
    c.fill();
  }
  c.restore();
}
