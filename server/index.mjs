import { migrateWorld } from "./world.mjs";
import { isType } from "../src/packages/policy.ts";
import { patch } from "./workspace.mjs";
import Fastify from "fastify";
import websocket from "@fastify/websocket";
import files from "@fastify/static";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
import { normalize, publicProfile } from "../src/profile.ts";
import { accounts } from "./accounts.mjs";
import { choices, party, placeParty } from "./party.mjs";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  prepare,
  project,
  apply,
  reconcileEvents,
  check,
  movementPreview,
  canObserveMove,
} from "./world.mjs";
const digest = (s) => createHash("sha256").update(s).digest("hex");
export async function server({
  dir = process.env.DATA_DIR || "data",
  admin = process.env.GUMMER_ADMIN,
  origin = process.env.PUBLIC_ORIGIN,
} = {}) {
  mkdirSync(resolve(dir, "assets"), { recursive: true });
  const db = new DatabaseSync(resolve(dir, "gummer.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS worlds(id TEXT PRIMARY KEY, body TEXT); CREATE TABLE IF NOT EXISTS identities(id TEXT PRIMARY KEY, world TEXT, name TEXT, role TEXT, hash TEXT UNIQUE, pass TEXT)",
  );
  const app = Fastify({ bodyLimit: 64 * 1024 * 1024 });
  const rooms = new Map();
  const members = (id) =>
    db.prepare("SELECT id,name,role FROM identities WHERE world=?").all(id);
  function room(id) {
    if (!rooms.has(id))
      rooms.set(id, {
        clients: new Map(),
        w: migrateWorld(
          JSON.parse(
            db.prepare("SELECT body FROM worlds WHERE id=?").get(id).body,
          ),
        ),
      });
    return rooms.get(id);
  }
  const auth = await accounts(app, db, admin, origin, rooms, room, broadcast);
  db.exec(
    "CREATE TABLE IF NOT EXISTS profiles(account TEXT PRIMARY KEY, body TEXT)",
  );
  function profile(id) {
    const row = db
      .prepare(
        "SELECT body FROM profiles JOIN identities USING(account) WHERE identities.id=?",
      )
      .get(id);
    return normalize(JSON.parse(row?.body ?? "{}"));
  }
  const assetPath = (id, key) => resolve(dir, "assets", digest(id + ":" + key));
  function send(ws, packet) {
    if (ws.readyState === 1) {
      if (ws.bufferedAmount > 16 * 1024 * 1024) ws.close(1013);
      else ws.send(JSON.stringify(packet));
    }
  }
  function sync(r, client, ack) {
    const { ws, known } = client;
    const u = client.preview ?? client.u;
    const connected = new Set([...r.clients.values()].map((c) => c.u.id));
    const people = db
      .prepare(
        "SELECT id,name,role,body FROM identities LEFT JOIN profiles USING(account) WHERE world=?",
      )
      .all(u.world)
      .map(({ id, name, role, body }) => ({
        id,
        name,
        role,
        online: connected.has(id),
        ...publicProfile(normalize(JSON.parse(body ?? "{}"))),
      }));
    const snapshot = project(r.w, u, people);
    const needed = new Set();
    function image(key) {
      if (typeof key === "string" && /^asset:[a-f0-9-]{36}$/i.test(key))
        needed.add(key);
    }
    for (const page of snapshot.pages) {
      image(page.cover);
      image(page.tokenStyle?.art);
    }
    for (const [, board] of snapshot.boards) {
      image(board.background);
      for (const token of board.tokens) image(token.art);
    }
    function scan(n) {
      if (n.type === "image") image(n.attrs?.src);
      for (const child of n.content ?? []) scan(child);
    }
    for (const [, doc] of snapshot.documents) scan(doc);
    for (const t of snapshot.schema?.templates ?? []) scan(t.doc);
    const assets = [];
    for (const key of needed)
      if (!known.has(key)) {
        const path = assetPath(u.world, key);
        if (existsSync(path)) assets.push([key, readFileSync(path, "utf8")]);
      }
    client.known = needed;
    send(ws, {
      state: {
        ...snapshot,
        presence: people.filter((x) => x.online),
        contacts:
          u.role === "spectator"
            ? []
            : people.filter((x) => x.role !== "spectator"),
        ...choices(r.w, u),
        pending: u.role === "gm" ? auth.unused(u.world) : [],
      },
      assets,
      keep: [...needed],
      profile: profile(client.u.id),
      me: { id: u.id, name: u.name, role: u.role },
      users: u.role === "gm" ? members(u.world) : [],
      online: [...new Set([...r.clients.values()].map((c) => c.u.name))],
      ack,
    });
  }
  function broadcast(r, actor, ack) {
    if (!db.isOpen) return;
    for (const c of r.clients.values())
      sync(r, c, c === actor ? ack : undefined);
  }
  app.addHook("onRequest", async (req, res) => {
    const expected = origin || req.protocol + "://" + req.headers.host;
    if (
      (req.headers.origin && req.headers.origin !== expected) ||
      (req.method === "POST" &&
        !req.headers["content-type"]?.startsWith("application/json"))
    )
      return res.code(403).send();
    res
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer");
  });
  await app.register(websocket, { options: { maxPayload: 64 * 1024 * 1024 } });
  app.get("/api/status", async () => ({ gummer: 1 }));
  app.post(
    "/api/host",
    {
      onRequest: async (req, res) => {
        if (!auth.user(req)?.admin)
          return res.code(403).send({ error: "Admin required" });
      },
    },
    async (req, res) => {
      try {
        const w = prepare(req.body),
          id = randomUUID();
        if (w.boards.some(([id]) => id === req.body.present)) {
          w.present = req.body.present;
          w.spawn = { x: 0, y: 0 };
        }
        for (const [key, value] of req.body.assets ?? []) {
          check(
            /^asset:[a-f0-9-]{36}$/i.test(key) &&
              /^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(
                value,
              ),
            "Unsupported image",
          );
          writeFileSync(assetPath(id, key), value);
        }
        db.exec("BEGIN");
        try {
          db.prepare("INSERT INTO worlds VALUES(?,?)").run(
            id,
            JSON.stringify(w),
          );
          auth.add(id, auth.user(req), "gm");
          const result = { world: id };
          db.exec("COMMIT");
          return result;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      } catch (e) {
        return res.code(400).send({ error: e.message });
      }
    },
  );
  app.get("/live", { websocket: true }, (ws, req) => {
    let client,
      r,
      busy = false,
      count = 0;
    const timeout = setTimeout(() => ws.close(1008), 12000);
    const timer = setInterval(() => (count = 0), 1000);
    let alive = true;
    ws.on("pong", () => {
      alive = true;
    });
    const pulse = setInterval(() => {
      if (client && auth.user(req)?.id !== client.u.account)
        return ws.close(4003);
      if (!alive) return ws.terminate();
      alive = false;
      if (ws.readyState === 1) ws.ping();
    }, 25000);
    const source = randomUUID();
    const viewers = new Set();
    let lastPreview = 0;
    function clearPreview() {
      for (const c of viewers)
        if (r.clients.has(c.ws)) send(c.ws, { ghost: { source } });
      viewers.clear();
    }
    ws.on("close", () => {
      clearPreview();
      clearInterval(pulse);
      clearTimeout(timeout);
      clearInterval(timer);
      if (client && r.clients.delete(ws)) {
        broadcast(r);
        if (!r.clients.size) rooms.delete(client.u.world);
      }
    });
    ws.on("message", async (bytes) => {
      if (++count > 40 || busy) return ws.close(1008);
      busy = true;
      let m;
      try {
        m = JSON.parse(bytes.toString());
        if (!client) {
          check(m.op === "join" && typeof m.world === "string");
          const u = auth.identity(req, m.world);
          check(u, "Sign in or request access");
          clearTimeout(timeout);
          r = room(u.world);
          client = { key: auth.key(req), u, ws, known: new Set() };
          if (m.preview) {
            check(u.role === "gm");
            const player = members(u.world).find(
              (p) => p.id === m.preview && p.role === "player",
            );
            check(player);
            client.preview = { ...player, world: u.world };
          }
          r.clients.set(ws, client);
          broadcast(r);
          return;
        }
        const { u } = client;
        check(r.clients.has(ws) && !client.preview);
        if (auth.user(req)?.id !== u.account) return ws.close(4003);
        if (m.op === "previewMove") {
          if (m.cancel === true) {
            clearPreview();
            return;
          }
          const now = Date.now();
          if (now - lastPreview < 40) return;
          lastPreview = now;
          const point = movementPreview(r.w, u, m);
          if (!point) {
            clearPreview();
            return;
          }
          for (const c of r.clients.values()) {
            if (c === client) continue;
            if (canObserveMove(r.w, c.preview ?? c.u, point)) {
              viewers.add(c);
              send(c.ws, { ghost: { source, ...point } });
            } else if (viewers.delete(c)) send(c.ws, { ghost: { source } });
          }
          return;
        }
        if (m.op === "move" || m.op === "patch") clearPreview();
        if (["invite", "cancel", "revoke"].includes(m.op)) {
          check(u.role === "gm");
          if (m.op === "invite")
            send(ws, { invite: auth.issue(u.world, m.role, m.count ?? 1) });
          else if (m.op === "cancel") auth.cancel(m.id, u.world);
          else {
            check(
              members(u.world).some((a) => a.id === m.user && a.role !== "gm"),
            );
            auth.remove(u.world, m.user);
          }
          broadcast(r);
          return;
        }
        check(m.seq === undefined || Number.isSafeInteger(m.seq));
        if (m.op === "profile") {
          check(m.profile && typeof m.profile === "object");
          db.prepare("INSERT OR REPLACE INTO profiles VALUES(?,?)").run(
            u.account,
            JSON.stringify(normalize(m.profile)),
          );
          for (const active of rooms.values())
            if (
              [...active.clients.values()].some(
                (c) => c.u.account === u.account,
              )
            )
              broadcast(active, client, m.seq);
          return;
        }
        const next = structuredClone(r.w);
        if (m.op === "patch") {
          patch(next, u, m);
          reconcileEvents(next);
          if (u.role !== "gm") {
            const allowed = new Set(client.known);
            for (const [key] of m.assets ?? []) {
              check(
                typeof key === "string" && !existsSync(assetPath(u.world, key)),
                "Use a new asset ID",
              );
              allowed.add(key);
            }
            for (const ref of JSON.stringify(m.pages ?? []).match(
              /asset:[a-f0-9-]{36}/gi,
            ) ?? [])
              check(allowed.has(ref), "Image is unavailable");
          }
          for (const [key, value] of m.assets ?? []) {
            check(
              /^asset:[a-f0-9-]{36}$/i.test(key) &&
                typeof value === "string" &&
                /^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(
                  value,
                ),
              "Unsupported image",
            );
            const path = assetPath(u.world, key);
            if (!existsSync(path)) writeFileSync(path, value, { flag: "wx" });
            else check(readFileSync(path, "utf8") === value, "Image conflict");
          }
          if (u.role === "player")
            for (const rec of m.pages ?? [])
              if (rec.base === null && isType(rec.page?.typeId, "core.pc"))
                party(next, u, { op: "activate", page: rec.key });
        } else if (["claim", "activate", "present"].includes(m.op))
          party(next, u, m);
        else
          apply(
            next,
            { ...u, ...publicProfile(profile(u.id)) },
            m,
            members(u.world),
          );
        if (m.op !== "move") placeParty(next, members(u.world));

        db.prepare("UPDATE worlds SET body=? WHERE id=?").run(
          JSON.stringify(next),
          u.world,
        );
        r.w = next;
        if (
          m.op === "move" &&
          !next.boards.some(
            ([id, b]) => id === m.board && (b.walls?.length || b.fog?.length),
          )
        ) {
          const { board, token, x, y } = m;
          for (const c of r.clients.values())
            if (canObserveMove(next, c.preview ?? c.u, m))
              send(c.ws, {
                move: { board, token, x, y, flipped: m.flipped },
                ack: c === client ? m.seq : undefined,
              });
        } else broadcast(r, client, m.seq);
      } catch (e) {
        send(ws, { error: e.message, rejected: m?.seq });
        if (!client) ws.close(4003);
        else if (r.clients.has(ws)) sync(r, client);
      } finally {
        busy = false;
      }
    });
  });
  await app.register(files, { root: resolve("dist") });
  app.addHook("onClose", async () => db.close());
  return app;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const app = await server();
  console.log(
    await app.listen({
      host: process.env.HOST || "127.0.0.1",
      port: Number(process.env.PORT || 3000),
    }),
  );
}
