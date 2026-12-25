import {
  randomUUID,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { ownsPC, check } from "./world.mjs";
const derive = promisify(scrypt);
const secret = () => randomBytes(32).toString("base64url");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const roles = ["gm", "player", "spectator"];
export async function accounts(app, db, admin, origin, rooms, room, broadcast) {
  const sql = (s) => db.prepare(s);
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE, pass TEXT, admin INTEGER);
CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, account TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS invites(id TEXT PRIMARY KEY, world TEXT, role TEXT,key TEXT UNIQUE);`);
  if (
    !sql("PRAGMA table_info(identities)")
      .all()
      .some((c) => c.name === "account")
  )
    db.exec("ALTER TABLE identities ADD COLUMN account TEXT;");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS membership ON identities(world,account)",
  );
  if (!sql("SELECT id FROM accounts WHERE admin=1").get()) {
    if (!admin && process.stdin.isTTY) {
      const { createInterface } = await import("node:readline/promises");
      const { Writable } = await import("node:stream");
      const rl = createInterface({
        input: process.stdin,
        output: new Writable({
          write(chunk, encoding, done) {
            done();
          },
        }),
        terminal: true,
      });
      try {
        process.stdout.write(
          "Choose a password for admin (8–256 characters, hidden): ",
        );
        admin = await rl.question("");
        process.stdout.write("\nConfirm password: ");
        check(admin === (await rl.question("")), "Passwords did not match");
        console.log();
      } finally {
        rl.close();
      }
    }
    check(
      typeof admin === "string" && admin.length >= 8 && admin.length <= 256,
      "Set GUMMER_ADMIN to the initial admin password (8+ characters) for first start.",
    );
    const id = randomUUID();
    sql("INSERT INTO accounts VALUES(?,?,?,1)").run(
      id,
      "admin",
      await derive(admin, id, 64),
    );
  }
  const key = (req) =>
    hash(req.headers.cookie?.match(/(?:^|; *)gummer=([^;]+)/)?.[1] ?? "");
  const user = (req) =>
    sql(
      "SELECT a.id,a.name,a.admin FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.key=? AND expires>?",
    ).get(key(req), Date.now());
  const identity = (req, id) =>
    sql(
      "SELECT id,world,name,role,account FROM identities WHERE world=? AND account=?",
    ).get(id, user(req)?.id ?? "");
  function add(world, a, role) {
    const id = randomUUID();
    sql(
      "INSERT INTO identities(id,world,name,role,account) VALUES(?,?,?,?,?)",
    ).run(id, world, a.name, role, a.id);
    return id;
  }
  function disconnect(match) {
    for (const r of rooms.values())
      for (const c of r.clients.values())
        if (match(c)) {
          r.clients.delete(c.ws);
          c.ws.close(4003);
        }
  }
  function update(id, w) {
    sql("UPDATE worlds SET body=? WHERE id=?").run(JSON.stringify(w), id);
    if (rooms.has(id)) {
      const r = rooms.get(id);
      r.w = w;
      broadcast(r);
    }
  }
  function remove(world, id) {
    const w = structuredClone(room(world).w);
    w.acl = w.acl.filter((a) => a.user !== id);
    w.controls = w.controls.filter((a) => a.user !== id);
    delete w.activePC?.[id];
    sql("DELETE FROM identities WHERE id=? AND world=?").run(id, world);
    disconnect((c) => c.u.id === id);
    update(world, w);
  }
  const last = (m) =>
    m.role === "gm" &&
    !sql(
      "SELECT id FROM identities WHERE world=? AND role='gm' AND id!=? AND account IS NOT NULL",
    ).get(m.world, m.id);
  const invite = (t) =>
    sql("SELECT id,world,role FROM invites WHERE key=?").get(hash(t));
  const attempts = new Map();
  app.post("/api/account", async (req, res) => {
    res.header("Cache-Control", "no-store");
    try {
      const { op, name, password, token, world, role, account, member, title } =
        req.body;
      const me = user(req);
      const cookie = (value, age) =>
        res.header(
          "Set-Cookie",
          "gummer=" +
            value +
            "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
            age +
            (origin?.startsWith("https:") || req.protocol === "https"
              ? "; Secure"
              : ""),
        );
      if (op === "login" || op === "register") {
        check(
          typeof name === "string" &&
            /^[\p{L}\p{N}_. -]{1,48}$/u.test(name) &&
            name === name.trim(),
          "Choose a username of 1–48 letters, digits, spaces or . _ -",
        );
        check(
          typeof password === "string" &&
            password.length >= 8 &&
            password.length <= 256,
          "Use 8–256 password characters",
        );
        const now = Date.now();
        for (const [ip, b] of attempts) if (b.until < now) attempts.delete(ip);
        const b = attempts.get(req.ip) ?? { until: now + 60000, n: 0 };
        attempts.set(req.ip, b);
        check(++b.n <= 40, "Please wait a minute before trying again.");
        let a = sql("SELECT * FROM accounts WHERE name=?").get(name);
        if (op === "register") {
          check(!a, "Username taken");
          const id = randomUUID(),
            pass = await derive(password, id, 64);
          check(
            sql("INSERT OR IGNORE INTO accounts VALUES(?,?,?,0)").run(
              id,
              name,
              pass,
            ).changes,
            "Username taken",
          );
          a = { id };
        } else {
          const pass = await derive(password, a?.id ?? "unknown", 64);
          check(
            a &&
              timingSafeEqual(a.pass, pass) &&
              sql("SELECT id FROM accounts WHERE id=? AND pass=?").get(
                a.id,
                pass,
              ),
            "Incorrect username or password",
          );
        }
        const t = secret();
        sql("DELETE FROM sessions WHERE expires<=? OR key=?").run(
          now,
          key(req),
        );
        sql("INSERT INTO sessions VALUES(?,?,?)").run(
          hash(t),
          a.id,
          now + 2592000000,
        );
        cookie(t, 2592000);
        return {};
      }
      if (op === "lobby") {
        const i = token ? invite(token) : null;
        const info = i ? { role: i.role, title: room(i.world).w.title } : null;
        if (!me) return { info };
        const campaigns = sql(
          `SELECT i.id member,w.id,json_extract(w.body,'$.title') title,i.role FROM worlds w LEFT JOIN identities i ON i.world=w.id AND i.account=? WHERE i.id IS NOT NULL OR ?=1`,
        ).all(me.id, me.admin);
        return {
          me,
          info,
          campaigns: campaigns.map(({ member, ...c }) => {
            if (c.role !== "player") return c;
            const world = room(c.id).w;
            const pc = world.pages.find(
              (p) =>
                p.id === world.activePC?.[member] &&
                ownsPC(world, { id: member, role: c.role }, p),
            );
            return { ...c, character: pc?.title };
          }),
          ...(me.admin
            ? {
                users: sql("SELECT id,name,admin FROM accounts").all(),
                members: sql(
                  "SELECT id,name,account,world,role FROM identities",
                ).all(),
              }
            : {}),
        };
      }
      check(me, "Sign in again");
      if (op === "logout") {
        sql("DELETE FROM sessions WHERE key=?").run(key(req));
        cookie("", 0);
        disconnect((c) => c.key === key(req));
        return {};
      }
      if (op === "accept") {
        db.exec("BEGIN IMMEDIATE");
        try {
          const i = invite(token);
          check(i, "Invitation already used or revoked");
          check(
            !identity(req, i.world),
            "Already a member. Open the campaign from home.",
          );
          add(i.world, me, i.role);
          sql("DELETE FROM invites WHERE id=?").run(i.id);
          db.exec("COMMIT");
          if (rooms.has(i.world)) broadcast(rooms.get(i.world));
          return { world: i.world };
        } catch (e) {
          if (db.isTransaction) db.exec("ROLLBACK");
          throw e;
        }
      }
      check(me.admin);
      const a = sql("SELECT id,name,admin FROM accounts WHERE id=?").get(
        account ?? "",
      );
      if (op === "reset" || op === "deleteUser") {
        check(a);
        if (op === "reset") {
          check(
            typeof password === "string" &&
              password.length >= 8 &&
              password.length <= 256,
            "Use 8–256 password characters",
          );
          const pass = await derive(password, a.id, 64);
          check(user(req)?.admin);
          sql("UPDATE accounts SET pass=? WHERE id=?").run(pass, a.id);
        } else {
          check(!a.admin);
          const ms = sql("SELECT * FROM identities WHERE account=?").all(a.id);
          check(!ms.some(last), "Assign another GM first");
          for (const m of ms) remove(m.world, m.id);
          sql("DELETE FROM accounts WHERE id=?").run(a.id);
        }
        sql("DELETE FROM sessions WHERE account=?").run(a.id);
        disconnect((c) => c.u.account === a.id);
        return {};
      }
      check(sql("SELECT id FROM worlds WHERE id=?").get(world));
      if (op === "rename") {
        check(typeof title === "string" && title.trim() && title.length <= 120);
        const w = structuredClone(room(world).w),
          p = w.pages.find((p) => !p.parentId);
        p.title = w.title = title.trim();
        p.revision = (p.revision ?? 0) + 1;
        w.revision++;
        update(world, w);
      } else if (op === "delete") {
        disconnect((c) => c.u.world === world);
        rooms.delete(world);
        for (const table of ["identities", "invites"])
          sql("DELETE FROM " + table + " WHERE world=?").run(world);
        sql("DELETE FROM worlds WHERE id=?").run(world);
      } else if (op === "membership") {
        const m = sql("SELECT * FROM identities WHERE id=? AND world=?").get(
          member ?? "",
          world,
        );
        if (member) check(m);
        if (role === "remove") {
          check(m && !last(m), "Assign another GM first");
          remove(world, m.id);
        } else {
          check(a && roles.includes(role));
          if (m) {
            check(!m.account || m.account === a.id);
            check(role === "gm" || !last(m), "Assign another GM first");
            sql(
              "UPDATE identities SET account=?,name=?,role=?,hash=NULL,pass=NULL WHERE id=?",
            ).run(a.id, a.name, role, m.id);
            disconnect((c) => c.u.id === m.id);
          } else add(world, a, role);
          if (rooms.has(world)) broadcast(rooms.get(world));
        }
      } else check(false);
      return {};
    } catch (e) {
      return res
        .code(400)
        .send({ error: e.code ? "Check membership or username" : e.message });
    }
  });
  function issue(world, role, count) {
    check(
      roles.includes(role) &&
        Number.isInteger(count) &&
        count >= 1 &&
        count <= 12,
    );
    return Array.from({ length: count }, () => {
      const t = secret();
      sql("INSERT INTO invites VALUES(?,?,?,?)").run(
        randomUUID(),
        world,
        role,
        hash(t),
      );
      return t;
    });
  }
  return {
    user,
    identity,
    key,
    add,
    remove,
    issue,
    unused: (id) => sql("SELECT id,role FROM invites WHERE world=?").all(id),
    cancel: (id, world) =>
      sql("DELETE FROM invites WHERE id=? AND world=?").run(id, world),
  };
}
