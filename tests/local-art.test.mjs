import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  copyFile,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { ClassicLevel } from "classic-level";

test("local import reads a copy of an installed pack and keeps token and portrait sources independent", async () => {
  const root = await mkdtemp(join(tmpdir(), "gummer-import-"));
  try {
    const system = join(root, "dnd5e");
    await mkdir(join(root, "src", "packages"), { recursive: true });
    await mkdir(join(system, "packs"), { recursive: true });
    const pack = { type: "Actor", name: "actors24", path: "packs/actors24" };
    await writeFile(
      join(system, "system.json"),
      JSON.stringify({ id: "dnd5e", packs: [pack] }),
    );
    await writeFile(
      join(root, "src/packages/revised.txt"),
      gzipSync(
        JSON.stringify([
          { id: "actors24.known", name: "Changed title", kind: "npc" },
          { id: "actors24.absent", name: "Absent", kind: "npc" },
        ]),
      ).toString("base64"),
    );
    await copyFile("src/assets/p0.webp", join(system, "face.webp"));
    await copyFile("src/assets/p1.webp", join(system, "piece.webp"));
    const db = new ClassicLevel(join(system, pack.path));
    await db.put(
      "!actors!known",
      JSON.stringify({
        _id: "known",
        img: "systems/dnd5e/face.webp",
        prototypeToken: { texture: { src: "systems/dnd5e/piece.webp" } },
      }),
    );
    await db.put(
      "!actors!unmatched",
      JSON.stringify({ _id: "unmatched", name: "Unknown" }),
    );
    await db.close();
    execFileSync(process.execPath, [resolve("scripts/local-art.mjs"), system], {
      cwd: root,
    });
    const read = async (name) =>
      JSON.parse(await readFile(join(root, ".local-art", name + ".json")));
    const entry = (await read("manifest"))["actors24.known"];
    assert.match(entry.portrait, /^\/.local-art\//);
    assert.notEqual(entry.portrait, entry.token);
    assert.deepEqual((await read("report")).missing, ["actors24.absent"]);
    assert.equal((await read("report")).unresolved.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
