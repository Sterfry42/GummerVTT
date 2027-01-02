import { flame } from "./effects";
import type { footprint } from "./areas";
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
export type Tool = "select" | "hand" | "measure" | "draw" | "wall" | "fog";

import { boxSelection, focusFrame, translate } from "./interactions";
import { prefs } from "./players";
import { shift } from "./modifiers";
export type Aim = {
  hint: string;
  chosen?: Set<string>;
  valid?: (t: Token) => boolean;
  preview?: Token;
  footprint?: (point: Point) => ReturnType<typeof footprint>;
  keyboard?: (e: KeyboardEvent) => void;
  click: (point: Point, t: Token | undefined, append: boolean) => void;
  cancel?: () => void;
};
export class Table extends Phaser.Scene {
  board!: Board;
  private flare?: { vertices: Point[]; start: number };
  alwaysLabels = localStorage.getItem("gummer.labels") === "always";
  private hovered = "";
  resolveArt = (t: Token) => t.art;
  activeTurn = "";
  acting = "";
  actAs?: (t: Token) => void;
  onContext = (_e: MouseEvent, _p: Point, _t?: Token) => {};
  preview = (_token?: string, _point?: Point) => {};
  private ghost?: Token;
  private shared = new Map<
    string,
    { token: string; point: Point; expires: number }
  >();
  private sent = 0;
  receive(source: string, token?: string, point?: Point) {
    if (token && point && this.board.find(token))
      this.shared.set(source, {
        token,
        point,
        expires: performance.now() + 2000,
      });
    else this.shared.delete(source);
    this.invalidate();
  }
  resetPreviews() {
    this.shared.clear();
    this.cancel();
  }

  selection = new Set<string>();
  get selected() {
    return [...this.selection].at(-1) ?? "";
  }
  set selected(id: string) {
    this.selection = new Set(id ? [id] : []);
  }
  get group() {
    return this.board.data.tokens.filter((t) => this.selection.has(t.id));
  }
  space = false;
  aim?: Aim;
  pointer?: Point;
  private rectangle?: Point[];
  private focusUntil = 0;
  private focused = new Set<string>();
  private animation = 0;
  private attack?: { hint: string; run: () => void };
  attackPreview: (t: Token, p: Point) => Table["attack"] = () => undefined;
  warn = (_s: string) => {};
  focusTokens(tokens: Token[], keep = shift) {
    if (!tokens.length || !this.surface) return;
    this.cancel();
    const dest = focusFrame(
      tokens,
      this.board.data.grid.step,
      this.scale.width,
      this.scale.height,
      this.zoom,
      keep,
    );
    const start = performance.now(),
      from = { ...this.center, zoom: this.zoom },
      duration =
        prefs.motion && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 260
          : 0;
    this.focused = new Set(tokens.map((t) => t.id));
    this.focusUntil = start + 1050;
    const tick = () => {
      const t = duration
        ? 1 - (1 - Math.min(1, (performance.now() - start) / duration)) ** 3
        : 1;
      this.center = {
        x: from.x + (dest.x - from.x) * t,
        y: from.y + (dest.y - from.y) * t,
      };
      this.zoom = from.zoom + (dest.zoom - from.zoom) * t;
      this.onZoom();
      this.invalidate();
      if (t < 1) this.animation = requestAnimationFrame(tick);
    };
    tick();
  }
  stopAim() {
    const old = this.aim;
    this.aim = undefined;
    old?.cancel?.();
    this.invalidate();
  }
  get interacting() {
    return !!(this.drag || this.aim);
  }
  moveGroup(dx: number, dy: number) {
    if (!translate(this.group, dx, dy, this.canMove)) {
      this.warn("Every selected token must be movable.");
      return;
    }
    this.onChange();
  }

  layers?: ReturnType<typeof import("./layerUI").layerTools>;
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
    button: number;
    select: boolean;
    add: boolean;
    initial: Set<string>;
    aim?: Aim;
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
    const onFlare = (event: Event) => {
      const { board, vertices } = (event as CustomEvent).detail;
      if (board === this.board.data.id && vertices.length === 3)
        this.flare = { vertices, start: performance.now() };
    };
    window.addEventListener("area-flare", onFlare);
    const removeFlare = () => window.removeEventListener("area-flare", onFlare);
    this.events.once("shutdown", removeFlare);
    this.events.once("destroy", removeFlare);
    this.surface = this.textures.createCanvas(
      "table",
      this.scale.width,
      this.scale.height,
    )!;
    const image = this.add.image(0, 0, "table").setOrigin(0);
    this.scale.on("resize", () => {
      this.surface.setSize(this.scale.width, this.scale.height);
      image.setSizeToFrame();
      this.cameras.main.setSize(this.scale.width, this.scale.height);
      this.invalidate();
    });
    const canvas = this.game.canvas;
    canvas.oncontextmenu = (e) => {
      if (!e.shiftKey) e.preventDefault();
    };
    const pos = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      this.scaleAt(this.zoom * Math.exp(-e.deltaY * 0.0014), pos(e));
    };
    canvas.onpointerdown = (e) => {
      if (e.button > 2 || (e.button === 2 && e.shiftKey)) return;
      cancelAnimationFrame(this.animation);
      if (e.button === 2) e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const start = pos(e),
        world = this.toWorld(start);
      this.touch.set(e.pointerId, start);
      if (this.touch.size > 1) {
        this.cancel(true);
        return;
      }
      const aim = !e.button && !this.space ? this.aim : undefined;
      if (!aim && !e.button && !this.space && this.layers?.start(e, world))
        return;
      const select = !aim && this.tool === "select" && !e.button && !this.space;
      const token = select ? this.hit(world) : undefined;
      this.drag = {
        button: e.button,
        aim,
        select,
        add: e.shiftKey,
        initial: new Set(this.selection),
        start,
        world,
        origin: { ...(token ?? this.center) },
        token,
        measure: !aim && this.tool === "measure" && !e.button && !this.space,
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
      if (this.layers?.drag(e, this.toWorld(p))) return;
      if (this.tool === "wall") this.invalidate();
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
      const hit = this.hit(this.toWorld(p));
      this.pointer = this.toWorld(p);
      if (this.aim) this.invalidate();
      canvas.style.cursor =
        this.aim || (["wall", "fog", "draw"].includes(this.tool) && !this.space)
          ? "crosshair"
          : this.space
            ? "grab"
            : this.tool === "hand"
              ? "grab"
              : this.tool === "measure"
                ? "crosshair"
                : hit
                  ? this.canMove(hit)
                    ? "move"
                    : "pointer"
                  : "default";
      if (!d || d.id !== e.pointerId) return;
      const dx = p.x - d.start.x,
        dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      if (!d.moved && d.token && !this.selection.has(d.token.id)) {
        if (!d.add) this.selection.clear();
        this.selection.add(d.token.id);
        this.onSelect();
      }
      d.moved = true;
      if (d.aim) return;
      if (d.measure) this.measurement = [d.world, this.toWorld(p)];
      else if (d.token) {
        if (!this.group.every(this.canMove)) return;
        this.attack =
          !e.shiftKey && !d.add && this.selection.size === 1
            ? this.attackPreview(d.token, this.pointer)
            : undefined;
        this.ghost ??= { ...d.token };
        this.board.place(
          this.ghost,
          { x: d.origin.x + dx / this.zoom, y: d.origin.y + dy / this.zoom },
          e.altKey,
          e.shiftKey,
        );
        if (!this.attack && this.selection.size === 1) this.sendGhost();
        else if (this.sent) {
          this.preview();
          this.sent = 0;
        }
      } else if (d.select && e.pointerType !== "touch")
        this.rectangle = [d.world, this.toWorld(p)];
      else
        this.center = {
          x: d.origin.x - dx / this.zoom,
          y: d.origin.y - dy / this.zoom,
        };
      this.invalidate();
    };
    canvas.onpointerup = (e) => {
      this.touch.delete(e.pointerId);
      if (this.layers?.drag(e, this.toWorld(pos(e)), true)) return;
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const ghost = this.ghost,
        rect = this.rectangle,
        attack = this.attack,
        p = this.toWorld(pos(e));
      this.cancel();
      if (!d.moved && d.button === 2) {
        if (this.aim) this.stopAim();
        else this.onContext(e, p, this.hit(p));
        return;
      }
      if (d.aim) {
        if (!d.moved && d.aim === this.aim)
          d.aim.click(p, this.hit(p), e.shiftKey);
        return;
      }
      if (!d.select) return;
      if (rect)
        this.selection = boxSelection(
          this.board.data.tokens,
          rect[0],
          rect[1],
          this.board.data.grid.step,
          d.add ? d.initial : [],
        );
      else if (!d.moved) {
        if (!d.add && d.token && (e.ctrlKey || e.metaKey) && this.actAs) {
          this.actAs(d.token);
          return;
        }
        if (d.add && d.token) {
          if (!this.selection.delete(d.token.id))
            this.selection.add(d.token.id);
        } else if (!d.add) this.selected = d.token?.id ?? "";
      } else if (d.token) {
        if (attack && !e.shiftKey) {
          attack.run();
          return;
        }
        if (!ghost) {
          this.warn("Every selected token must be movable.");
          return;
        }
        if (ghost.x !== d.token.x || ghost.y !== d.token.y)
          this.moveGroup(ghost.x - d.token.x, ghost.y - d.token.y);
      }
      this.onSelect();
      this.invalidate();
    };
    canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
      if (this.touch.has(e.pointerId)) this.cancel();
    };
    canvas.ondblclick = (e) => {
      const t = this.hit(this.toWorld(pos(e)));
      if (!this.aim && t && this.tool === "select") this.edit(t);
    };
    this.fit();
    this.ready();
  }
  private sendGhost() {
    const now = performance.now();
    if (this.ghost && (!this.sent || now - this.sent >= 80)) {
      this.sent = now;
      this.preview(this.ghost.id, { x: this.ghost.x, y: this.ghost.y });
    }
  }
  cancel(pinch = false) {
    this.layers?.cancel();
    cancelAnimationFrame(this.animation);
    this.attack = undefined;
    this.rectangle = undefined;
    if (this.ghost) this.preview();
    this.sent = 0;
    this.ghost = undefined;
    if (!pinch) this.touch.clear();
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
    cancelAnimationFrame(this.animation);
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
    const now = performance.now();
    for (const [source, g] of this.shared)
      if (g.expires < now) this.receive(source);
    const animate =
      this.focused.size &&
      prefs.motion &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (this.flare) {
      this.invalidate();
      if (now - this.flare.start >= 850) this.flare = undefined;
    }
    if (animate) this.invalidate();
    if (this.focused.size && now > this.focusUntil) {
      this.focused.clear();
      this.invalidate();
    }
    if (
      this.ghost &&
      !this.attack &&
      this.selection.size === 1 &&
      now - this.sent > 600
    )
      this.sendGhost();
    if (!this.dirty) return;
    this.dirty = false;
    const { tokens, background, grid: g } = this.board.data;
    const w = this.scale.width,
      h = this.scale.height,
      c = this.surface.context,
      z = this.zoom;
    const used = new Set([
      this.aim?.preview?.art ?? "",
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
    const lead = this.ghost && this.board.find(this.ghost.id);
    const ghosts: Token[] =
      lead && !this.attack
        ? this.group.map((t) => ({
            ...t,
            x: t.x + this.ghost!.x - lead.x,
            y: t.y + this.ghost!.y - lead.y,
          }))
        : [];
    if (this.flare) {
      const [o, a, b] = this.flare.vertices;
      const phase = (now - this.flare.start) / 850;
      c.save();
      c.beginPath();
      c.moveTo(o.x, o.y);
      c.lineTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.closePath();
      c.clip();
      c.globalAlpha = Math.min(0.76, (1 - phase) * 2);
      c.fillStyle = "#ff5e1644";
      c.fill();
      const size = Math.hypot(a.x - b.x, a.y - b.y);
      for (let i = 0; i < 44; i++) {
        const u = (i * 0.618) % 1,
          t = (phase * 1.6 + (i % 11) / 11) % 1;
        if (t > phase * 3) continue;
        c.save();
        c.translate(
          o.x + (a.x + u * (b.x - a.x) - o.x) * t,
          o.y + (a.y + u * (b.y - a.y) - o.y) * t,
        );
        flame(c, size * (0.035 + t * 0.052), phase * 8 + i);
        c.restore();
      }
      c.restore();
    }
    const area = this.pointer && this.aim?.footprint?.(this.pointer);
    if (area) {
      c.save();
      c.beginPath();
      if (area.radius)
        c.arc(area.origin.x, area.origin.y, area.radius, 0, 2 * Math.PI);
      else {
        area.vertices.forEach((v, i) =>
          i ? c.lineTo(v.x, v.y) : c.moveTo(v.x, v.y),
        );
        c.closePath();
      }
      c.fillStyle = "#59c9ff40";
      c.fill();
      c.lineWidth = 2 / z;
      c.strokeStyle = "#acf1ff";
      c.stroke();
      c.setLineDash([5 / z, 5 / z]);
      c.beginPath();
      c.moveTo(area.origin.x, area.origin.y);
      c.lineTo(area.tip.x, area.tip.y);
      c.stroke();
      c.restore();
    }
    const placement = this.aim?.preview;
    if (placement && this.pointer) {
      this.board.place(placement, this.pointer);
      ghosts.push(placement);
    }
    for (const g of this.shared.values()) {
      const t = this.board.find(g.token);
      if (t) ghosts.push({ ...t, ...g.point });
    }
    for (const t of [...tokens, ...ghosts]) {
      const r = g.step * t.size * 0.455,
        im = this.asset(this.resolveArt(t));
      c.save();
      const ghost = ghosts.includes(t);
      if (ghost) c.globalAlpha = 0.62;
      else if (t.hidden) c.globalAlpha = 0.42;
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
      // Keep outlines and symbols at screen scale even when zoomed out.
      c.scale(1 / z, 1 / z);
      const radius = r * z;
      const turn = !ghost && t.id === this.activeTurn;
      if (!ghost && t.id === this.hovered) {
        c.fillStyle = "#ffffff26";
        c.fill();
      }
      c.strokeStyle = "#10151b";
      c.lineWidth = 5;
      c.stroke();
      c.strokeStyle = turn ? "#ffce61" : t.color;
      c.lineWidth = turn ? 4 : 2;
      if (turn) {
        c.shadowColor = "#ffbe43";
        c.shadowBlur = 10;
        c.shadowOffsetY = 0;
      }
      c.stroke();
      c.shadowColor = "transparent";
      if (!ghost && this.selection.has(t.id)) {
        c.beginPath();
        c.arc(0, 0, radius + 4, 0, Math.PI * 2);
        c.lineWidth = 4;
        c.strokeStyle = "#0e151f";
        c.stroke();
        c.lineWidth = 2;
        c.strokeStyle = "white";
        c.stroke();
      }
      if (!ghost && this.focused.has(t.id)) {
        const pulse = animate ? ((this.focusUntil - now) % 525) / 525 : 1;
        c.save();
        c.globalAlpha = pulse;
        c.beginPath();
        c.arc(0, 0, radius + 8 + (1 - pulse) * 18, 0, Math.PI * 2);
        c.strokeStyle = "#fff2ad";
        c.lineWidth = 3;
        c.stroke();
        c.restore();
      }
      if (!ghost && t.id === this.acting) {
        c.beginPath();
        c.moveTo(-8, -radius - 16);
        c.lineTo(8, -radius - 16);
        c.lineTo(0, -radius - 7);
        c.closePath();
        c.lineJoin = "round";
        c.lineWidth = 3;
        c.strokeStyle = "#102420";
        c.stroke();
        c.fillStyle = "#8affdb";
        c.fill();
      }
      const badge = (x: number, y: number, label: string, color: string) => {
        c.beginPath();
        c.arc(x, y, 7, 0, Math.PI * 2);
        c.strokeStyle = "#0e151f";
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = color;
        c.fill();
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = "#0e151f";
        c.font = "bold 12px sans-serif";
        c.fillText(label, x, y);
      };
      if (!ghost && t.properties?.status)
        badge(-radius * 0.72, -radius * 0.72, "!", "#ffe19a");
      if (!ghost && this.aim?.chosen?.has(t.id))
        badge(radius * 0.72, -radius * 0.72, "✓", "#83ffd4");
      else if (!ghost && (area?.contains(t) || this.aim?.valid?.(t))) {
        if (area) badge(radius * 0.72, -radius * 0.72, "✓", "#acf1ff");
        c.beginPath();
        c.arc(0, 0, Math.max(0, radius - 4), 0, 2 * Math.PI);
        c.fillStyle = "#78ffd339";
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = "#83ffd4";
        c.setLineDash([4, 4]);
        c.stroke();
      }
      c.restore();
      if (
        !ghost &&
        (this.alwaysLabels || t.id === this.hovered || this.selection.has(t.id))
      )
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
    if (this.rectangle) {
      const [a, b] = this.rectangle;
      c.fillStyle = "#72d6ff32";
      c.strokeStyle = "#9bdcff";
      c.lineWidth = 1.5 / z;
      c.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    }
    if (this.pointer && (this.aim || this.attack)) {
      const { x, y } = this.pointer;
      this.label(c, this.attack?.hint ?? this.aim!.hint, x, y - 45 / z);
    }
    const lines = ghosts
      .filter((t) => t !== placement)
      .map((t) => [this.board.find(t.id)!, t] as Point[]);
    if (this.measurement) lines.push(this.measurement);
    for (const [a, b] of lines) {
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
    this.layers?.paint(c);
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
