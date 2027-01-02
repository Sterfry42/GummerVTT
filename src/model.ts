import { v4 as uuid } from "uuid";
import { validLayers, type Layers } from "./layers.ts";
import { embedded, snapshot } from "./instances.ts";
export const colors = [
  "#6de4bc",
  "#ffbd65",
  "#b3a1ff",
  "#ff7977",
  "#76c4ff",
  "#f7a1db",
];
export const portraits = ["ranger", "smith", "mage", "wolf"];
export type Point = { x: number; y: number };
export interface Token extends Point {
  hidden?: boolean;
  // Property-only records are accepted for migration of older boards.
  instance?:
    | import("./instances.ts").Instance
    | {
        id: string;
        properties: Record<string, unknown>;
        quantities?: Record<string, Record<string, number>>;
      };
  target?: import("./packages/registry.ts").Ref;
  properties?: Record<string, unknown>;
  id: string;
  name: string;
  size: number;
  flipped?: boolean;
  color: string;
  art: string;
}
export interface BoardData extends Layers {
  version: 1;
  id: string;
  name: string;
  background: string;
  grid: {
    step: number;
    offsetX: number;
    offsetY: number;
    visible: boolean;
    snap: boolean;
    opacity: number;
  };
  tokens: Token[];
}
const id = () => uuid();
export function newBoard(demo = false): BoardData {
  const board: BoardData = {
    id: id(),
    version: 1,
    name: demo ? "Emberfall Crossing" : "Untitled board",
    background: demo ? "bridge" : "",
    grid: {
      step: 80,
      offsetX: 0,
      offsetY: 0,
      visible: true,
      snap: true,
      opacity: 24,
    },
    tokens: [],
  };
  if (demo)
    board.tokens = ["Elara", "McGummer", "Nyx", "Dire Wolf"].map((name, i) => ({
      id: id(),
      name,
      art: portraits[i],
      size: 1,
      color: colors[i],
      x: [-360, -120, -440, 120][i],
      y: [-40, 40, 40, -40][i],
    }));
  return board;
}
// Coordinates are token centers in world pixels. Even sizes center on intersections.
export class Board {
  data: BoardData;
  constructor(data: BoardData) {
    this.data = data;
  }
  find(key: string) {
    return this.data.tokens.find((t) => t.id === key);
  }
  place(token: Token, p: Point, free = false, invert = false) {
    const { step, offsetX, offsetY, snap } = this.data.grid;
    const align = (v: number, offset: number) =>
      snap !== invert && !free
        ? (Math.round((v - offset) / step - token.size / 2) + token.size / 2) *
            step +
          offset
        : v;
    token.x = align(p.x, offsetX);
    token.y = align(p.y, offsetY);
  }
  add(p: Point, source?: Token) {
    const token: Token = source
      ? {
          ...structuredClone(source),
          id: id(),
          name: source.name.slice(0, 55) + " copy",
        }
      : {
          ...p,
          id: id(),
          name: "Token " + (this.data.tokens.length + 1),
          art: "",
          color: colors[this.data.tokens.length % colors.length],
          size: 1,
        };
    const page = embedded(token.instance);
    if (page) {
      token.instance = snapshot(page, page.doc);
      embedded(token.instance)!.title = token.name;
    } else if (token.instance) token.instance.id = id();
    this.place(token, p);
    while (this.data.tokens.some((t) => t.x === token.x && t.y === token.y))
      token.x += this.data.grid.step;
    this.data.tokens.push(token);
    return token;
  }
  remove(key: string) {
    this.data.tokens = this.data.tokens.filter((t) => t.id !== key);
  }
}
export function parseBoard(json: string): BoardData {
  const b = JSON.parse(json),
    g = b?.grid;
  const valid = (v: unknown, max = 60) =>
    typeof v === "string" && v.trim().length > 0 && v.length <= max;
  const num = (v: number, min = -1e7, max = 1e7) =>
    Number.isFinite(v) && v >= min && v <= max;
  const art = (v: string, choices: string[]) =>
    v === "" ||
    choices.includes(v) ||
    (typeof v === "string" &&
      /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(v));
  const ids = new Set();
  if (
    !g ||
    !validLayers(b) ||
    b.version !== 1 ||
    !valid(b.id) ||
    !valid(b.name) ||
    !art(b.background, ["bridge"]) ||
    !num(g.step, 16, 300) ||
    !num(g.offsetX) ||
    !num(g.offsetY) ||
    !num(g.opacity, 0, 100) ||
    typeof g.snap !== "boolean" ||
    typeof g.visible !== "boolean" ||
    !Array.isArray(b.tokens)
  )
    throw Error("Invalid board");
  for (const t of b.tokens) {
    if (
      !valid(t?.id) ||
      ids.has(t.id) ||
      !valid(t.name) ||
      !num(t.x) ||
      !num(t.y) ||
      (t.flipped !== undefined && typeof t.flipped !== "boolean") ||
      !Number.isInteger(t.size) ||
      !num(t.size, 1, 6) ||
      !art(t.art, portraits) ||
      !/^#[a-f0-9]{6}$/i.test(t.color)
    )
      throw Error("Invalid token");
    if (
      t.instance &&
      (!valid(t.instance.id) ||
        !t.instance.properties ||
        typeof t.instance.properties !== "object" ||
        Array.isArray(t.instance.properties))
    )
      throw Error("Invalid encounter instance");
    ids.add(t.id);
  }
  return b;
}
