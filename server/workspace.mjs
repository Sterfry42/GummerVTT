import { isDeepStrictEqual as equal } from "node:util";
import { memberships } from "../src/instances.ts";
import { validateDatabase } from "./membership.mjs";
import { parseBoard } from "../src/model.ts";
import { personalType, isType } from "../src/packages/policy.ts";
import { access, check, ownsPC, hasSecret, restoreSecrets } from "./world.mjs";
const id = (x) =>
  typeof x === "string" &&
  /^[a-z0-9_-]{1,100}$/i.test(x) &&
  !Object.hasOwn(Object.prototype, x);
const art = (x) => typeof x === "string" && /^asset:[a-f0-9-]{36}$/i.test(x);
const safeArt = (x) =>
  !x || art(x) || ["bridge", "ranger", "smith", "mage", "wolf"].includes(x);
function documentCheck(node, depth = 0) {
  check(
    depth < 80 &&
      typeof node?.type === "string" &&
      (!node.content || Array.isArray(node.content)),
    "Invalid document",
  );
  if (node.type === "statistics") {
    const a = node.attrs;
    check(
      id(a?.id) &&
        Array.isArray(a.rows) &&
        a.rows.length <= 500 &&
        a.rows.every(
          (r) =>
            id(r?.id) &&
            typeof r.name === "string" &&
            (r.metric === undefined || typeof r.metric === "string") &&
            Number.isFinite(r.base) &&
            [undefined, "sum", "count", "min", "max", "average"].includes(
              r.operation,
            ),
        ) &&
        new Set(a.rows.map((r) => r.id)).size === a.rows.length,
      "Invalid statistics",
    );
    check(
      Array.isArray(a.sources) &&
        a.sources.length <= 100 &&
        a.sources.every(
          (s) =>
            id(s?.page) &&
            [undefined, "features", "inventory", "spells"].includes(
              s.collection,
            ) &&
            (!s.block || id(s.block)) &&
            (!s.condition || typeof s.condition === "string") &&
            (s.quantity === undefined || typeof s.quantity === "boolean"),
        ),
      "Invalid statistics sources",
    );
  }
  if (node.type === "text") check(typeof node.text === "string");
  if (node.type === "image")
    check(safeArt(node.attrs?.src), "Use an uploaded image");
  if (node.attrs?.src) check(safeArt(node.attrs.src));
  for (const child of node.content ?? []) documentCheck(child, depth + 1);
}
function validateSources(before, after, rights) {
  const prior = new Map();
  function visit(n, fn) {
    if (n?.type === "gmSection") return;
    if (n?.type === "statistics") fn(n.attrs);
    for (const child of n?.content ?? []) visit(child, fn);
  }
  visit(before, (a) => prior.set(a.id, a.sources));
  visit(after, (a) => {
    const old = prior.get(a.id);
    a.sources = a.sources.map((s) => {
      const token = /^restricted_(\d+)$/.exec(s.page);
      if (token) {
        const original = old?.[Number(token[1])];
        check(
          original &&
            (!rights.has(original.page) ||
              rights.get(original.page) === "none"),
          "Invalid restricted source",
        );
        return original;
      }
      check(
        ["view", "control", "edit", "owner"].includes(rights.get(s.page)),
        "Statistics source unavailable",
      );
      return s;
    });
  });
}
function boardCheck(board) {
  const copy = structuredClone(board);
  if (art(copy.background)) copy.background = "";
  for (const t of copy.tokens) if (art(t.art)) t.art = "";
  parseBoard(JSON.stringify(copy));
  check(id(board.id));
}
// Apply to a private copy of the world. No changes become visible until every
// record and the final parent graph have passed validation.
export function patch(w, u, m) {
  const gm = u.role === "gm",
    pages = new Map(w.pages.map((p) => [p.id, p])),
    docs = new Map(w.documents),
    boards = new Map(w.boards);
  check(u.role !== "spectator");
  const rights = new Map(w.pages.map((p) => [p.id, access(w, u, p)]));
  const root = w.pages.find((p) => !p.parentId);
  const personal = new Set();
  let onboarding = false;
  const touched = new Set();
  for (const { key, base, page, doc } of m.pages ?? []) {
    check(id(key) && !touched.has(key));
    touched.add(key);
    const old = pages.get(key);
    check(
      (old?.revision ?? null) === base,
      "Page changed elsewhere. Reopen and try again.",
    );
    if (!page) {
      check(gm && old && old !== root);
      pages.delete(key);
      docs.delete(key);
      continue;
    }
    check(!("doc" in page));
    check(
      !isType(page.typeId, "core.ability") &&
        (!isType(page.typeId, "core.rule") ||
          (old?.typeId === page.typeId &&
            equal(old.properties, page.properties) &&
            old.title === page.title &&
            equal(docs.get(key), doc))),
      "Package definitions are read-only",
    );
    check(
      page.id === key &&
        typeof page.title === "string" &&
        page.title.trim() &&
        page.title.length <= 250 &&
        typeof page.typeId === "string" &&
        doc?.type === "doc" &&
        safeArt(page.cover) &&
        safeArt(page.tokenStyle?.art),
      "Invalid page",
    );
    check(
      page.properties &&
        typeof page.properties === "object" &&
        !Array.isArray(page.properties),
    );
    if (page.typeId === "five.pc" && !old)
      check(page.database, "Missing character components");
    for (const db of [
      ...(page.database || page.typeId === "core.database"
        ? [page.database]
        : []),
      ...Object.values(page.collections ?? {}),
    ]) {
      check(
        (page.typeId === "core.database" || db?.explicitOnly === true) &&
          db &&
          Array.isArray(db.views) &&
          db.views.length &&
          db.views.every(
            (v) =>
              id(v.id) &&
              typeof v.name === "string" &&
              Array.isArray(v.columns) &&
              Array.isArray(v.rules) &&
              v.rules.every((r) => typeof r?.key === "string"),
          ),
        "Invalid database",
      );
    }
    documentCheck(doc);
    const copy = structuredClone(page);
    delete copy.right;
    if (!gm) {
      check(!hasSecret(doc));
      delete copy.boardOnly;
      delete copy.properties["five.migrationBackup"];
      if (old?.properties?.["five.migrationBackup"])
        copy.properties["five.migrationBackup"] =
          old.properties["five.migrationBackup"];
      function restoreNested(copy, old) {
        for (const [key, database] of Object.entries(copy.collections ?? {})) {
          restoreNested({ database }, { database: old?.collections?.[key] });
        }
        if (old?.database?.entries) {
          for (const e of copy.database?.entries ?? []) {
            const previous = old.database.entries.find((x) => x.id === e.id);
            if (e.instance) check(!hasSecret(e.instance.doc));
            if (e.instance && previous?.instance?.id === e.instance.id) {
              if (!e.instance.origin)
                e.instance.origin = previous.instance.origin;
              restoreSecrets(previous.instance.doc, e.instance.doc);
              restoreNested(e.instance, previous.instance);
            }
            if (
              previous &&
              e.source === "restricted:" + e.id &&
              (!rights.has(previous.source) ||
                rights.get(previous.source) === "none")
            )
              Object.assign(e, structuredClone(previous));
            else if (previous)
              for (const f of old.database.localFields ?? []) {
                if (
                  f.kind !== "relation" ||
                  !Array.isArray(previous.values[f.id]) ||
                  !copy.database.localFields?.some((x) => x.id === f.id)
                )
                  continue;
                const hidden = previous.values[f.id].filter(
                  (id) => !rights.has(id) || rights.get(id) === "none",
                );
                if (hidden.length)
                  e.values[f.id] = [
                    ...new Set([...(e.values[f.id] ?? []), ...hidden]),
                  ];
              }
          }
        }
      }
      restoreNested(copy, old);
      if (!old) {
        check(
          !copy.boardId &&
            !(
              copy.typeId.startsWith("five.") &&
              w.disabled.includes("five.revised")
            ),
        );
        if (isType(copy.typeId, "core.pc")) {
          check(!onboarding && m.onboarding === true && !copy.parentId);
          onboarding = true;
          copy.parentId =
            w.pages.find(
              (p) =>
                isType(p.database?.defaultType, "core.pc") &&
                p.parentId === root.id,
            )?.id ?? root.id;
        } else {
          check(personalType(copy.typeId) && id(copy.parentId));
          personal.add(key);
        }
        w.acl.push(
          { page: key, user: "*", right: "none" },
          { page: key, user: u.id, right: "owner" },
        );
        rights.set(key, "owner");
      } else {
        check(["edit", "owner"].includes(rights.get(key)));
        check(old.typeId === copy.typeId && old.boardId === copy.boardId);
        // The stored parent may be hidden in the recipient's projection.
        copy.parentId = old.parentId;
        restoreSecrets(docs.get(key), doc);
      }
    }
    check(
      key === root.id
        ? copy.typeId === "core.campaign" && !copy.parentId
        : copy.typeId !== "core.campaign" && id(copy.parentId),
    );
    copy.createdBy = old?.createdBy ?? u.id;
    copy.createdAt = old?.createdAt ?? Date.now();
    copy.updatedBy = u.id;
    copy.updatedAt = Date.now();
    copy.revision = (base ?? 0) + 1;
    pages.set(key, copy);
    docs.set(key, doc);
  }
  for (const { key, base, data } of m.boards ?? []) {
    check(gm && id(key));
    const current = boards.get(key);
    check(
      (current ? (current.versionCounter ?? 0) : null) === base,
      "Scene changed elsewhere. Reopen and try again.",
    );
    if (!data) {
      boards.delete(key);
      continue;
    }
    check(data.id === key);
    boardCheck(data);
    for (const t of data.tokens) {
      delete t.movable;
      delete t.playerControlled;
    }
    data.versionCounter = (base ?? 0) + 1;
    boards.set(key, data);
  }
  const identities = new Set(pages.keys());
  function validateNested(p, depth, changed, old) {
    check(
      depth <= 32 &&
        id(p.id) &&
        !identities.has(p.id) &&
        p.doc?.type === "doc" &&
        typeof p.title === "string" &&
        typeof p.typeId === "string" &&
        (!p.origin || typeof p.origin === "string") &&
        safeArt(p.cover) &&
        safeArt(p.tokenStyle?.art),
      "Invalid instance",
    );
    identities.add(p.id);
    if (changed) {
      documentCheck(p.doc);
      if (!gm) {
        const scoped = new Map(rights);
        scoped.set(p.id, "owner");
        validateSources(old?.doc, p.doc, scoped);
        if (!old) check(!hasSecret(p.doc));
      }
    }
    for (const row of memberships(p))
      if (row.instance)
        validateNested(
          row.instance,
          depth + 1,
          changed,
          old &&
            memberships(old).find(
              (e) => e.id === row.id && e.source === row.source,
            )?.instance,
        );
  }
  for (const p of pages.values()) {
    const old = w.pages.find((x) => x.id === p.id);
    for (const row of memberships(p))
      if (row.instance)
        validateNested(
          row.instance,
          1,
          touched.has(p.id),
          old &&
            memberships(old).find(
              (e) => e.id === row.id && e.source === row.source,
            )?.instance,
        );
  }
  for (const b of boards.values())
    for (const t of b.tokens)
      if (t.instance?.doc) {
        validateNested(t.instance, 1, gm);
      }
  for (const key of touched) {
    const p = pages.get(key);
    if (!p) continue;
    const old = w.pages.find((x) => x.id === key);
    if (old?.typeId === "five.pc" && old.database) check(p.database);
    if (!gm)
      validateSources(new Map(w.documents).get(key), docs.get(key), rights);
    validateDatabase(
      p,
      old,
      (id) =>
        pages.has(id) &&
        (gm || ["view", "control", "edit", "owner"].includes(rights.get(id))),
      gm || rights.get(key) === "owner",
      w.disabled ?? [],
    );
  }
  const referenced = new Set();
  for (const p of pages.values()) {
    const seen = new Set();
    let q = p;
    while (q !== pages.get(root.id)) {
      check(q && !seen.has(q.id), "Broken page hierarchy");
      seen.add(q.id);
      q = pages.get(q.parentId);
    }
    if (personal.has(p.id)) {
      let node = pages.get(p.parentId);
      while (node && !isType(node.typeId, "core.pc")) {
        check(["owner", "edit"].includes(rights.get(node.id)));
        node = pages.get(node.parentId);
      }
      check(ownsPC(w, u, node));
    }
    if (p.boardId) {
      check(boards.has(p.boardId) && !referenced.has(p.boardId));
      referenced.add(p.boardId);
    }
  }
  check(boards.size === referenced.size);
  if (m.schema) {
    check(
      gm && Array.isArray(m.schema.templates) && Array.isArray(m.schema.fields),
    );
    check(
      (w.schemaRevision ?? 0) === m.schemaBase,
      "Template catalog changed elsewhere",
    );
    for (const t of m.schema.templates) {
      check(/^custom\.[a-f0-9-]+$/.test(t.id));
      documentCheck(t.doc);
    }
    w.schema = m.schema;
    w.schemaRevision = (w.schemaRevision ?? 0) + 1;
  }
  if (m.disabled) {
    check(
      gm &&
        Array.isArray(m.disabled) &&
        m.disabled.every((k) => typeof k === "string"),
    );
    w.disabled = m.disabled;
  }
  w.pages = [...pages.values()];
  w.documents = [...docs];
  w.boards = [...boards];
  w.title = pages.get(root.id).title;
  w.acl = w.acl.filter((a) => pages.has(a.page));
  w.controls = w.controls.filter((a) =>
    boards.get(a.board)?.tokens.some((t) => t.id === a.token),
  );
  w.revision++;
}
