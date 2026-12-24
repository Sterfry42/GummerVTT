import { patch } from "./workspace.mjs";
import Fastify from "fastify";
import websocket from "@fastify/websocket";
import files from "@fastify/static";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { prepare, project, apply, check, access } from "./world.mjs";
const secret = () => randomBytes(32).toString("base64url");
const digest = (s) => createHash("sha256").update(s).digest("hex");
const derive = promisify(scrypt);
export async function server({
  dir = process.env.DATA_DIR || "data",
  admin = process.env.GUMMER_ADMIN,
  origin = process.env.PUBLIC_ORIGIN,
} = {}) {
  check(
    typeof admin === "string" && admin.length >= 20,
    "Set GUMMER_ADMIN to a random secret of at least 20 characters",
  );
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
        w: JSON.parse(
          db.prepare("SELECT body FROM worlds WHERE id=?").get(id).body,
        ),
      });
    return rooms.get(id);
  }
  function add(id, name, role, pass = null) {
    const token = secret(),
      uid = randomUUID();
    db.prepare("INSERT INTO identities VALUES(?,?,?,?,?,?)").run(
      uid,
      id,
      name,
      role,
      digest(token),
      pass,
    );
    return { token, id: uid };
  }
  const assetPath = (id, key) => resolve(dir, "assets", digest(id + ":" + key));
  function send(ws, packet) {
    if (ws.readyState === 1) {
      if (ws.bufferedAmount > 16 * 1024 * 1024) ws.close(1013);
      else ws.send(JSON.stringify(packet));
    }
  }
  function sync(r, client, ack) {
    const { ws, u, known } = client;
    const snapshot = project(r.w, u);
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
      state: snapshot,
      assets,
      keep: [...needed],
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
    if (req.headers.origin && req.headers.origin !== expected)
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
        if (
          !timingSafeEqual(
            Buffer.from(digest(req.headers.authorization || "")),
            Buffer.from(digest("Bearer " + admin)),
          )
        )
          return res.code(403).send({ error: "Check the server admin key" });
      },
    },
    async (req, res) => {
      try {
        const w = prepare(req.body),
          id = randomUUID();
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
          const result = add(id, "GM", "gm");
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
  const attempts = new Map();
  app.get("/live", { websocket: true }, (ws) => {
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
      if (!alive) return ws.terminate();
      alive = false;
      if (ws.readyState === 1) ws.ping();
    }, 25000);
    ws.on("close", () => {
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
          check(m.op === "join" && typeof m.token === "string");
          const u = db
            .prepare("SELECT * FROM identities WHERE hash=?")
            .get(digest(m.token));
          check(u);
          if (u.pass) {
            check(m.password, "Password required");
            const previous = attempts.get(u.id);
            const bucket =
              previous && previous.until > Date.now()
                ? previous
                : { until: Date.now() + 60000, n: 0 };
            attempts.set(u.id, bucket);
            check(++bucket.n <= 8, "Too many attempts. Wait one minute.");
            check(
              typeof m.password === "string" &&
                m.password.length <= 128 &&
                timingSafeEqual(
                  await derive(m.password, u.id, 32),
                  Buffer.from(u.pass, "hex"),
                ),
              "Password required or incorrect",
            );
            attempts.delete(u.id);
          }
          check(
            ws.readyState === 1 &&
              db.prepare("SELECT id FROM identities WHERE id=?").get(u.id),
          );
          clearTimeout(timeout);
          r = room(u.world);
          client = { u, ws, known: new Set() };
          r.clients.set(ws, client);
          broadcast(r);
          return;
        }
        const { u } = client;
        if (m.op === "invite") {
          check(
            u.role === "gm" &&
              ["player", "spectator"].includes(m.role) &&
              typeof m.name === "string" &&
              m.name.trim() &&
              m.name.length <= 48 &&
              typeof m.password === "string" &&
              m.password.length <= 128,
          );
          const identity = add(u.world, m.name.trim(), m.role);
          if (m.password) {
            const pass = (await derive(m.password, identity.id, 32)).toString(
              "hex",
            );
            db.prepare("UPDATE identities SET pass=? WHERE id=?").run(
              pass,
              identity.id,
            );
          }
          send(ws, { invite: identity.token });
          broadcast(r);
          return;
        }
        if (m.op === "revoke") {
          check(u.role === "gm" && m.user !== u.id);
          db.prepare(
            "DELETE FROM identities WHERE world=? AND id=? AND role!='gm'",
          ).run(u.world, m.user);
          for (const c of r.clients.values())
            if (c.u.id === m.user) {
              r.clients.delete(c.ws);
              c.ws.close(4003);
            }
          broadcast(r);
          return;
        }
        check(r.clients.has(ws));
        check(m.seq === undefined || Number.isSafeInteger(m.seq));
        const next = structuredClone(r.w);
        if (m.op === "patch") {
          patch(next, u, m);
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
        } else apply(next, u, m, members(u.world));
        db.prepare("UPDATE worlds SET body=? WHERE id=?").run(
          JSON.stringify(next),
          u.world,
        );
        r.w = next;
        if (m.op === "move") {
          const { board, token, x, y } = m,
            scene = next.pages.find((p) => p.boardId === board);
          for (const c of r.clients.values())
            if (access(next, c.u, scene) !== "none")
              send(c.ws, {
                move: { board, token, x, y },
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
