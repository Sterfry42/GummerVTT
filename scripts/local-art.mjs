// Development only. Inspect a disposable copy so LevelDB never writes to the installation.
import { ClassicLevel } from "classic-level";
import {
  readFile,
  writeFile,
  mkdir,
  cp,
  mkdtemp,
  realpath,
  rm,
  stat,
} from "node:fs/promises";
import {
  resolve,
  relative,
  join,
  basename,
  extname,
  isAbsolute,
} from "node:path";
import { tmpdir } from "node:os";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
if (!process.argv[2])
  throw Error("Pass the path to the installed dnd5e system folder");
const root = await realpath(process.argv[2]);
const system = JSON.parse(await readFile(join(root, "system.json"), "utf8"));
if (system.id !== "dnd5e") throw Error("Expected a dnd5e system installation");
const rows = JSON.parse(
  gunzipSync(
    Buffer.from(await readFile("src/packages/revised.txt", "utf8"), "base64"),
  ),
);
const byId = new Map(rows.map((r) => [r.id, r]));
const out = resolve(".local-art");
await mkdir(out, { recursive: true });
const manifest = {},
  unresolved = [];
function inside(base, file) {
  const path = relative(base, file);
  return !path.startsWith("..") && !isAbsolute(path);
}
async function image(src, id, role) {
  if (!src) return;
  try {
    const file = await realpath(
      resolve(root, decodeURIComponent(src).replace(/^systems\/dnd5e\//, "")),
    );
    if (!inside(root, file) || !/[.](webp|png|jpg|jpeg|gif)$/i.test(file))
      throw Error();
    const data = await readFile(file);
    const name =
      createHash("sha256").update(data).digest("hex").slice(0, 24) +
      extname(file);
    await writeFile(join(out, name), data);
    (manifest[id] ??= {})[role] = "/.local-art/" + name;
  } catch {
    unresolved.push({ id, role, src });
  }
}
for (const pack of system.packs ?? []) {
  if (!["Actor", "Item"].includes(pack.type)) continue;
  const folder = resolve(root, pack.path);
  if (!inside(root, folder)) continue;
  const prefix = pack.name + ".";
  const candidates = rows.filter((r) => r.id.startsWith(prefix));
  if (!candidates.length) continue;
  async function inspect(doc) {
    let row = byId.get(prefix + doc._id);
    if (!row) {
      const hits = candidates.filter(
        (r) => r.name === doc.name && r.kind === doc.type,
      );
      if (hits.length !== 1) {
        unresolved.push({ source: prefix + doc._id, name: doc.name });
        return;
      }
      row = hits[0];
    }
    await image(doc.img, row.id, "portrait");
    await image(doc.prototypeToken?.texture?.src, row.id, "token");
  }
  try {
    if ((await stat(folder)).isFile()) {
      const text = await readFile(folder, "utf8");
      for (const doc of text.trim().startsWith("[")
        ? JSON.parse(text)
        : text
            .split(/\r?\n/)
            .filter(Boolean)
            .map((x) => JSON.parse(x)))
        await inspect(doc);
    } else {
      const dir = await mkdtemp(join(tmpdir(), "gummer-art-"));
      try {
        await cp(folder, join(dir, "pack"), {
          recursive: true,
          filter: (p) => basename(p) !== "LOCK",
        });
        const db = new ClassicLevel(join(dir, "pack"), {
          createIfMissing: false,
        });
        try {
          await db.open();
          for await (const [key, value] of db.iterator()) {
            if (!/^!(actors|items)![^.!]+$/.test(key)) continue;
            await inspect(JSON.parse(value));
          }
        } finally {
          await db.close();
        }
      } finally {
        if (inside(tmpdir(), dir) && basename(dir).startsWith("gummer-art-"))
          await rm(dir, { recursive: true, force: true });
      }
    }
  } catch (e) {
    unresolved.push({ pack: pack.name, reason: e.message });
  }
}
const missing = rows
  .filter((r) => r.kind !== "rule" && !manifest[r.id])
  .map((r) => r.id);
await writeFile(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
await writeFile(
  join(out, "report.json"),
  JSON.stringify({ missing, unresolved }, null, 2),
);
console.log(
  "Matched",
  Object.keys(manifest).length,
  "missing",
  missing.length,
  "unresolved",
  unresolved.length,
  "· .local-art/report.json",
);
