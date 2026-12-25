import { assets as storedAssets } from "./storage";
import Phaser from "phaser";
import type { Board, Point, Token } from "./model";
import bridge from "./assets/bridge.webp";
import ranger from "./assets/p0.webp";
import smith from "./assets/p1.webp";
import mage from "./assets/p2.webp";
import wolf from "./assets/p3.webp";
const assets: Record<string, string> = { bridge, ranger, smith, mage, wolf };
export const url = (key: string) =>
  Object.hasOwn(assets, key) ? assets[key] : (storedAssets.get(key) ?? key);
export type Tool = "select" | "hand" | "measure";

export class Table extends Phaser.Scene {
  board!: Board;
  alwaysLabels = localStorage.getItem("gummer.labels") === "always";
  private hovered = "";
  resolveArt = (t: Token) => t.art;
  activeTurn = "";
  selected = "";
  tool: Tool = "select";
  center = { x: 0, y: 0 };
  zoom = 1;
  canMove = (_token: Token) => true;
  onChange = () => {};
  onSelect = () => {};
  onZoom = () => {};
  edit = (_token: Token) => {};
  private surface!: Phaser.Textures.CanvasTexture;
  private artCache = new Map<string, HTMLImageElement>();
  private dirty = true;
  private measurement?: Point[];
  private drag?: {
    start: Point;
    world: Point;
    origin: Point;
    token?: Token;
    measure: boolean;
    moved: boolean;
    id: number;
  };
  private touch = new Map<number, Point>();
  ready = () => {};
  create() {
    this.surface = this.textures.createCanvas(
      "table",
      this.scale.width,
      this.scale.height,
    )!;
    const image = this.add.image(0, 0, "table").setOrigin(0);
    this.scale.on("resize", () => {
      this.surface.setSize(this.scale.width, this.scale.height);
      image.setSizeToFrame();
      this.invalidate();
    });
    const canvas = this.game.canvas;
    canvas.oncontextmenu = (e) => e.preventDefault();
    const pos = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      this.scaleAt(this.zoom * Math.exp(-e.deltaY * 0.0014), pos(e));
    };
    canvas.onpointerdown = (e) => {
      if (e.button > 2) return;
      canvas.setPointerCapture(e.pointerId);
      const start = pos(e),
        world = this.toWorld(start);
      this.touch.set(e.pointerId, start);
      if (this.touch.size > 1) {
        this.cancel();
        return;
      }
      const select = this.tool === "select" && !e.button;
      const token = select ? this.hit(world) : undefined;
      if (select) {
        this.selected = token?.id || "";
        this.onSelect();
      }
      this.drag = {
        start,
        world,
        origin: { ...(token && this.canMove(token) ? token : this.center) },
        token: token && this.canMove(token) ? token : undefined,
        measure: this.tool === "measure" && !e.button,
        moved: false,
        id: e.pointerId,
      };
      if (this.drag.measure) this.measurement = [world, world];
      this.invalidate();
    };
    canvas.onpointerleave = () => {
      this.hovered = "";
      this.invalidate();
    };
    canvas.onpointermove = (e) => {
      const p = pos(e),
        previous = this.touch.get(e.pointerId);
      if (previous) {
        this.touch.set(e.pointerId, p);
        if (this.touch.size === 2) {
          const q = [...this.touch.entries()].find(
            ([id]) => id !== e.pointerId,
          )![1];
          this.scaleAt(
            (this.zoom * Math.hypot(p.x - q.x, p.y - q.y)) /
              Math.max(1, Math.hypot(previous.x - q.x, previous.y - q.y)),
            q,
          );
          return;
        }
      }
      const d = this.drag;
      const hover =
        e.pointerType === "touch" ? "" : (this.hit(this.toWorld(p))?.id ?? "");
      if (hover !== this.hovered) {
        this.hovered = hover;
        this.invalidate();
      }
      canvas.style.cursor =
        this.tool === "hand"
          ? "grab"
          : this.tool === "measure"
            ? "crosshair"
            : this.hit(this.toWorld(p))
              ? "move"
              : "default";
      if (!d || d.id !== e.pointerId) return;
      const dx = p.x - d.start.x,
        dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      if (d.measure) this.measurement = [d.world, this.toWorld(p)];
      else if (d.token)
        this.board.place(
          d.token,
          { x: d.origin.x + dx / this.zoom, y: d.origin.y + dy / this.zoom },
          e.altKey,
        );
      else
        this.center = {
          x: d.origin.x - dx / this.zoom,
          y: d.origin.y - dy / this.zoom,
        };
      this.invalidate();
    };
    canvas.onpointerup = (e) => {
      this.touch.delete(e.pointerId);
      const d = this.drag;
      this.drag = undefined;
      this.measurement = undefined;
      if (d?.moved && d.token) this.onChange();
      this.invalidate();
    };
    canvas.onpointercancel = (e) => {
      this.touch.delete(e.pointerId);
      this.cancel();
    };
    canvas.ondblclick = (e) => {
      const t = this.hit(this.toWorld(pos(e)));
      if (t && this.tool === "select") this.edit(t);
    };
    this.fit();
    this.ready();
  }
  cancel() {
    const d = this.drag;
    if (d?.token) {
      d.token.x = d.origin.x;
      d.token.y = d.origin.y;
    }
    this.drag = undefined;
    this.measurement = undefined;
    this.invalidate();
  }
  hit(p: Point) {
    return this.board.data.tokens
      .slice()
      .reverse()
      .find(
        (t) =>
          Math.hypot(t.x - p.x, t.y - p.y) <=
          (this.board.data.grid.step * t.size) / 2,
      );
  }
  toWorld(p: Point) {
    return {
      x: this.center.x + (p.x - this.scale.width / 2) / this.zoom,
      y: this.center.y + (p.y - this.scale.height / 2) / this.zoom,
    };
  }
  scaleAt(
    value: number,
    p = { x: this.scale.width / 2, y: this.scale.height / 2 },
  ) {
    const a = this.toWorld(p);
    this.zoom = Phaser.Math.Clamp(value, 0.1, 4);
    const b = this.toWorld(p);
    this.center.x += a.x - b.x;
    this.center.y += a.y - b.y;
    this.onZoom();
    this.invalidate();
  }
  fit() {
    this.center = { x: 0, y: 0 };
    const key = this.board.data.background;
    const im = this.asset(key);
    const w = this.scale.width,
      h = this.scale.height;
    this.scaleAt(
      !im
        ? 1
        : key === "bridge"
          ? Math.max(w / 1586, h / 992)
          : Math.min(w / (im.naturalWidth || w), h / (im.naturalHeight || h)),
    );
  }
  invalidate() {
    this.dirty = true;
  }
  asset(key: string) {
    if (!key) return;
    if (!this.artCache.has(key)) {
      const img = new Image();
      img.onload = () => this.invalidate();
      img.src = url(key);
      this.artCache.set(key, img);
    }
    return this.artCache.get(key);
  }
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const { tokens, background, grid: g } = this.board.data;
    const w = this.scale.width,
      h = this.scale.height,
      c = this.surface.context,
      z = this.zoom;
    const used = new Set([
      background,
      ...tokens.map((t) => this.resolveArt(t)),
    ]);
    for (const k of this.artCache.keys())
      if (!used.has(k)) this.artCache.delete(k);
    c.fillStyle = "#22262c";
    c.fillRect(0, 0, w, h);
    c.save();
    c.translate(w / 2 - this.center.x * z, h / 2 - this.center.y * z);
    c.scale(z, z);
    const map = this.asset(background);
    if (map?.naturalWidth)
      c.drawImage(map, -map.naturalWidth / 2, -map.naturalHeight / 2);
    const tl = this.toWorld({ x: 0, y: 0 }),
      br = this.toWorld({ x: w, y: h });
    if (g.visible) {
      c.beginPath();
      for (
        let x = g.offsetX + Math.ceil((tl.x - g.offsetX) / g.step) * g.step;
        x <= br.x;
        x += g.step
      ) {
        c.moveTo(x, tl.y);
        c.lineTo(x, br.y);
      }
      for (
        let y = g.offsetY + Math.ceil((tl.y - g.offsetY) / g.step) * g.step;
        y <= br.y;
        y += g.step
      ) {
        c.moveTo(tl.x, y);
        c.lineTo(br.x, y);
      }
      c.strokeStyle = "rgba(235,246,255," + g.opacity / 100 + ")";
      c.lineWidth = 1 / z;
      if (map?.naturalWidth) {
        c.save();
        const bounds = new Path2D();
        bounds.rect(
          -map.naturalWidth / 2,
          -map.naturalHeight / 2,
          map.naturalWidth,
          map.naturalHeight,
        );
        c.clip(bounds);
        c.stroke();
        c.restore();
        bounds.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
        c.save();
        c.clip(bounds, "evenodd");
        c.globalAlpha = 0.2;
        c.stroke();
        c.restore();
      } else c.stroke();
    }
    for (const t of tokens) {
      const r = g.step * t.size * 0.455,
        im = this.asset(this.resolveArt(t));
      c.save();
      if (t.hidden) c.globalAlpha = 0.42;
      c.translate(t.x, t.y);
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.shadowColor = "#000";
      c.shadowBlur = 10;
      c.shadowOffsetY = 4;
      c.fillStyle = "#252932";
      c.fill();
      c.shadowColor = "transparent";
      c.save();
      c.clip();
      if (im?.naturalWidth) {
        if (t.flipped) c.scale(-1, 1);
        const side = Math.min(im.width, im.height);
        c.drawImage(
          im,
          (im.width - side) / 2,
          (im.height - side) / 2,
          side,
          side,
          -r,
          -r,
          2 * r,
          2 * r,
        );
      } else {
        c.fillStyle = t.color;
        c.font = "bold " + r + "px sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(t.name[0], 0, 0);
      }
      c.restore();
      c.strokeStyle = "#10151b";
      c.lineWidth = 7 / z;
      c.stroke();
      c.strokeStyle = t.color;
      c.lineWidth = 3 / z;
      c.stroke();
      if (t.id === this.activeTurn) {
        c.beginPath();
        c.arc(0, 0, r + 11 / z, 0, Math.PI * 2);
        c.lineWidth = 4 / z;
        c.strokeStyle = "#ffc95e";
        c.stroke();
      }
      if (t.id === this.selected) {
        c.beginPath();
        c.arc(0, 0, r + 6 / z, 0, Math.PI * 2);
        c.lineWidth = 2 / z;
        c.strokeStyle = "white";
        c.stroke();
      }
      c.restore();
      if (this.alwaysLabels || t.id === this.hovered || t.id === this.selected)
        this.label(
          c,
          t.hidden
            ? "Hidden · " + t.name
            : t.properties?.status
              ? t.name + " · " + String(t.properties.status)
              : t.name,
          t.x,
          t.y + r + 14 / z,
        );
    }
    if (this.measurement) {
      const [a, b] = this.measurement;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.strokeStyle = "#91ffdd";
      c.lineWidth = 3 / z;
      c.stroke();
      this.label(
        c,
        (Math.hypot(b.x - a.x, b.y - a.y) / g.step).toFixed(1) + " squares",
        b.x,
        b.y - 18 / z,
      );
    }
    c.restore();
    this.surface.refresh();
  }
  label(c: CanvasRenderingContext2D, text: string, x: number, y: number) {
    c.save();
    c.translate(x, y);
    c.scale(1 / this.zoom, 1 / this.zoom);
    c.font = "bold 12px Manrope, sans-serif";
    const w = Math.min(180, c.measureText(text).width) + 16;
    c.beginPath();
    c.roundRect(-w / 2, -11, w, 22, 6);
    c.fillStyle = "#11151cef";
    c.fill();
    c.fillStyle = "white";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, 0, 0, 180);
    c.restore();
  }
}
