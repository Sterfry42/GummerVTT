import { flame, type Die } from "./effects";
import { World, Body, Plane, Vec3, ConvexPolyhedron } from "cannon-es";
import {
  Vector3,
  Quaternion,
  BoxGeometry,
  TetrahedronGeometry,
  OctahedronGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  Color,
} from "three";
import { packageDice } from "./players";
import type { Profile } from "./profile";

function solid(sides: number) {
  const shape = packageDice().find((d) => d.sides === sides)?.shape ?? sides;
  const vertices: Vector3[] = [],
    faces: number[][] = [];
  if (shape === 10 || shape === 100) {
    vertices.push(new Vector3(0, 0, 1.12), new Vector3(0, 0, -1.12));
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      vertices.push(
        new Vector3(
          Math.cos(a),
          Math.sin(a),
          (i % 2 ? -1 : 1) * 1.12 * Math.tan(Math.PI / 10) ** 2,
        ),
      );
      const f = [i % 2, 2 + i, 2 + ((i + 1) % 10), 2 + ((i + 2) % 10)];
      faces.push(i % 2 ? f.reverse() : f);
    }
  } else {
    const geo =
      shape === 4
        ? new TetrahedronGeometry()
        : shape === 6
          ? new BoxGeometry().toNonIndexed()
          : shape === 8
            ? new OctahedronGeometry()
            : shape === 12
              ? new DodecahedronGeometry()
              : new IcosahedronGeometry();
    const normals: Vector3[] = [];
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i += 3) {
      const tri = [0, 1, 2].map((j) =>
        new Vector3().fromBufferAttribute(pos, i + j).normalize(),
      );
      const n = tri[1]
        .clone()
        .sub(tri[0])
        .cross(tri[2].clone().sub(tri[0]))
        .normalize();
      let index = normals.findIndex((v) => v.dot(n) > 0.9999);
      if (index < 0) {
        index = normals.push(n) - 1;
        faces.push([]);
      }
      for (const v of tri) {
        let k = vertices.findIndex((u) => u.distanceToSquared(v) < 1e-8);
        if (k < 0) k = vertices.push(v) - 1;
        if (!faces[index].includes(k)) faces[index].push(k);
      }
    }
    geo.dispose();
    faces.forEach((face, i) => {
      const x = vertices[face[0]]
          .clone()
          .projectOnPlane(normals[i])
          .normalize(),
        y = normals[i].clone().cross(x);
      const angle = (k: number) =>
        Math.atan2(vertices[k].dot(y), vertices[k].dot(x));
      face.sort((a, b) => angle(a) - angle(b));
    });
  }
  return {
    vertices,
    faces,
    bodyShape: new ConvexPolyhedron({
      vertices: vertices.map((v) => new Vec3(v.x, v.y, v.z)),
      faces,
    }),
  };
}
let audio: AudioContext | undefined;
// Successive bounces get closer together and quieter. A short resonant knock
// underneath the high-frequency attack gives each impact a wooden surface.
export function clatter(count: number) {
  if (!window.AudioContext) return;
  const a = (audio ??= new AudioContext());
  if (a.state === "suspended") void a.resume();
  const amount = Math.min(3, count);
  for (let die = 0; die < amount; die++) {
    let time = a.currentTime + die * 0.039;
    for (let hop = 0; hop < 4; hop++) {
      const buffer = a.createBuffer(
        1,
        Math.ceil(0.085 * a.sampleRate),
        a.sampleRate,
      );
      const samples = buffer.getChannelData(0);
      const f = 360 + Math.random() * 240;
      const gain = (0.19 * Math.pow(0.64, hop)) / Math.sqrt(amount);
      for (let i = 0; i < samples.length; i++) {
        const t = i / a.sampleRate;
        samples[i] =
          gain *
          ((Math.random() * 2 - 1) * Math.exp(-215 * t) +
            (0.62 * Math.sin(2 * Math.PI * f * t) +
              0.26 * Math.sin(4.7 * Math.PI * f * t)) *
              Math.exp(-74 * t));
      }
      const hit = a.createBufferSource();
      hit.buffer = buffer;
      hit.connect(a.destination);
      hit.start(time);
      time += (0.12 + Math.random() * 0.035) * Math.pow(0.64, hop);
    }
  }
}
const pending: (() => void)[] = [];
export function toss(
  values: number[],
  sides: number,
  color: string,
  p: Profile,
  preview?: HTMLElement,
  mixed?: Die[],
) {
  const motion =
    p.motion && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!preview) {
    pending.push(() => draw());
    if (pending.length > 1) return;
  }
  draw();
  function draw() {
    const canvas = document.createElement("canvas");
    canvas.className = "diceCanvas";
    canvas.ariaLabel =
      mixed
        ?.map((d) =>
          [d.effect, "d" + d.sides, d.value].filter(Boolean).join(" "),
        )
        .join(", ") ?? "d" + sides + " · " + values.join(", ");
    if (preview) preview.replaceChildren(canvas);
    else
      (
        Array.from(document.querySelectorAll("dialog[open]")).at(-1) ??
        document.body
      ).append(canvas);
    const ctx = canvas.getContext("2d")!;
    const width = canvas.clientWidth || 360,
      height = canvas.clientHeight || 180;
    const ratio = Math.min(2, devicePixelRatio);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    const cols = Math.min(
        values.length,
        Math.ceil(Math.sqrt((values.length * width) / height)),
      ),
      rows = Math.ceil(values.length / cols);
    const scale = Math.min(48, width / (cols * 2.6), height / (rows * 2.6));
    const world = new World({ gravity: new Vec3(0, 0, -35) });
    world.defaultContactMaterial.restitution = 0.4;
    function wall(x: number, y: number, rx: number, ry: number) {
      const b = new Body({ shape: new Plane(), position: new Vec3(x, y, 0) });
      b.quaternion.setFromEuler(rx, ry, 0);
      world.addBody(b);
    }
    wall(0, 0, 0, 0);
    for (const sign of [-1, 1]) {
      wall((sign * width) / (2 * scale), 0, 0, (-sign * Math.PI) / 2);
      wall(0, (sign * height) / (2 * scale), (sign * Math.PI) / 2, 0);
    }
    const geometry = (sides: number) => {
      const shape = solid(sides);
      const n = shape.bodyShape.faceNormals[0];
      const end = new Quaternion().setFromUnitVectors(
        new Vector3(n.x, n.y, n.z),
        new Vector3(-0.17, 0.22, 1).normalize(),
      );
      return { ...shape, end, sides };
    };
    const cache = new Map<number, ReturnType<typeof geometry>>();
    const dice = values.map((value, i) => {
      const count = mixed?.[i].sides ?? sides;
      if (!cache.has(count)) cache.set(count, geometry(count));
      const shape = cache.get(count)!;
      const x =
          ((i % cols) -
            (Math.min(cols, values.length - Math.floor(i / cols) * cols) - 1) /
              2) *
          2.5,
        y = (Math.floor(i / cols) - (rows - 1) / 2) * 2.5;
      const body = new Body({
        mass: 1,
        shape: shape.bodyShape,
        position: new Vec3(x, y, 3 + Math.random() * 3),
        angularDamping: 0.35,
      });
      body.velocity.set(
        -x * 1.6 + Math.random() * 9 - 4,
        -y * 1.6 + Math.random() * 7 - 3,
        2,
      );
      body.angularVelocity.set(8 + Math.random() * 8, 10, 5);
      world.addBody(body);
      return { body, value, x, y, shape, fire: mixed?.[i].effect === "fire" };
    });
    let start = performance.now(),
      last = start,
      sounded = false;
    function frame(now: number) {
      if (
        !canvas.isConnected ||
        (!preview && canvas.closest("dialog:not([open])"))
      ) {
        finish();
        return;
      }
      const t = motion ? (now - start) / 1000 : 2;
      const mix = Math.min(1, Math.max(0, (t - 0.95) / 0.44)),
        ease = mix * mix * (3 - 2 * mix);
      if (motion && mix === 0)
        world.step(1 / 90, Math.min(0.05, (now - last) / 1000), 5);
      last = now;
      if (
        !sounded &&
        p.sound &&
        (!motion || world.contacts.length || mix > 0)
      ) {
        clatter(values.length);
        sounded = true;
      }
      ctx.clearRect(0, 0, width, height);
      for (const { body, value, x, y, shape, fire } of dice.sort(
        (a, b) => a.body.position.z - b.body.position.z,
      )) {
        const { vertices, faces, bodyShape, sides, end } = shape;
        const q = body.quaternion,
          r = new Quaternion(q.x, q.y, q.z, q.w).slerp(end, ease);
        const points = vertices.map((v) => v.clone().applyQuaternion(r));
        const pos = body.position;
        ctx.save();
        ctx.translate(
          width / 2 + scale * (pos.x * (1 - ease) + x * ease),
          height / 2 - scale * (pos.y * (1 - ease) + y * ease),
        );
        const size = scale * (1 + 0.022 * pos.z * (1 - ease));
        ctx.shadowColor = "#0009";
        ctx.shadowBlur = size * 0.25;
        ctx.shadowOffsetY = size * 0.13;
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.64, 0, Math.PI * 2);
        ctx.fillStyle = "#1119";
        ctx.fill();
        ctx.shadowColor = "transparent";
        if (fire) flame(ctx, size, t * 9);
        faces.forEach((face, i) => {
          const n = bodyShape.faceNormals[i],
            v = new Vector3(n.x, n.y, n.z).applyQuaternion(r);
          if (v.z <= 0) return;
          const light = 0.38 + 0.6 * v.z - 0.25 * v.x + 0.24 * v.y;
          const tint = new Color(fire ? "#e94d13" : color)
            .multiplyScalar(light)
            .addScalar(0.016 * light);
          ctx.fillStyle = tint.getStyle();
          ctx.strokeStyle = "rgba(255,255,255,.53)";
          ctx.lineWidth = Math.max(0.6, size * 0.026);
          ctx.lineJoin = "round";
          ctx.beginPath();
          let cx = 0,
            cy = 0;
          for (const k of face) {
            const px = points[k].x * size,
              py = -points[k].y * size;
            ctx.lineTo(px, py);
            cx += px;
            cy += py;
          }
          ctx.closePath();
          ctx.fill();
          if (!fire && p.finish !== "Polished") {
            ctx.save();
            ctx.clip();
            // Project the finish onto the face so it rotates with the die.
            const a = points[face[0]],
              b = points[face[1]],
              c = points[face.at(-1)!];
            ctx.transform(
              (b.x - a.x) * size,
              (a.y - b.y) * size,
              (c.x - a.x) * size,
              (a.y - c.y) * size,
              a.x * size,
              -a.y * size,
            );
            if (p.finish === "Glitter") {
              for (let k = 1; k <= 42; k++) {
                ctx.fillStyle = k % 3 ? "#fff7" : "#ffd780cc";
                ctx.fillRect(
                  (k * 0.618 + i * 0.31) % 1,
                  (k * k * 0.331 + i * 0.19) % 1,
                  0.027,
                  0.027,
                );
              }
            } else if (p.finish === "Metal") {
              const sheen = ctx.createLinearGradient(0, 0, 1, 0.45);
              const peak = 0.45 + 0.27 * v.x;
              sheen.addColorStop(0, "#0006");
              sheen.addColorStop(peak, "#fff9");
              sheen.addColorStop(peak + 0.13, "#fff1");
              sheen.addColorStop(1, "#0005");
              ctx.fillStyle = sheen;
              ctx.fillRect(-2, -2, 5, 5);
            } else {
              ctx.lineWidth = 0.032;
              ctx.strokeStyle = "#ffffff50";
              for (let k = -1; k < 4; k++) {
                const path = new Path2D(),
                  y = k * 0.34;
                path.moveTo(-0.5, y);
                path.bezierCurveTo(
                  0.32,
                  y + 0.56,
                  0.28,
                  y - 0.2,
                  1.7,
                  y + 0.39,
                );
                ctx.stroke(path);
              }
            }
            ctx.restore();
          }
          ctx.stroke();
          if (v.z < 0.34 || (i !== 0 && sides !== faces.length)) return;
          ctx.save();
          ctx.translate(cx / face.length, cy / face.length);
          ctx.scale(1, v.z);
          ctx.globalAlpha = i === 0 ? 1 : 0.66;
          ctx.fillStyle =
            tint.r * 0.3 + tint.g * 0.6 + tint.b * 0.1 > 0.4
              ? "#151724"
              : "#fff7db";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.font =
            "800 " +
            size * (i === 0 ? (sides === 20 ? 0.45 : 0.52) : 0.26) +
            "px system-ui";
          ctx.fillText(
            String(((value + i - 1) % sides) + 1),
            0,
            0,
            size * 0.68,
          );
          ctx.restore();
        });
        ctx.restore();
      }
      if (mix < 1) requestAnimationFrame(frame);
      else if (!preview) setTimeout(finish, pending.length > 1 ? 440 : 1200);
    }
    function finish() {
      canvas.remove();
      if (!preview) {
        pending.shift();
        pending[0]?.();
      }
    }
    frame(start);
  }
}
