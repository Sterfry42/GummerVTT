import { editInk, inSight } from "../src/layers.ts";
import { migrateToken, sheetData } from "../src/entities.ts";
import { embedded } from "../src/instances.ts";
import { definition } from "../src/packages/registry.ts";
import { upgrade } from "../src/membership.ts";
import "../src/packages/revised.ts";
import { testV5, v5, vampire } from "../src/packages/vtm.ts";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { setRecords } from "../src/packages/fiveActions.ts";
setRecords(
  JSON.parse(
    gunzipSync(
      Buffer.from(
        readFileSync(
          new URL("../src/packages/revised.txt", import.meta.url),
          "utf8",
        ),
        "base64",
      ),
    ),
  ),
);
import { execute, applyEffect, rollDeferredDamage } from "../src/actions.ts";
import { readSheet, writeSheet, section } from "../src/sections.ts";
import {
  transition,
  initiative,
  reconcile,
  announcement,
} from "../src/events.ts";
import { isType } from "../src/packages/policy.ts";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual as equal } from "node:util";
import { translate } from "../src/interactions.ts";
import { newBoard, parseBoard } from "../src/model.ts";
import { rollMode } from "../src/dice.ts";
export const check = (condition, message = "Access denied") => {
  if (!condition) throw Error(message);
};
export const rights = ["none", "view", "control", "edit", "owner"];
export function migrateWorld(x) {
  const context = {
    pages: new Map(x.pages.map((p) => [p.id, p])),
    docs: new Map(x.documents),
    enabled: (id) => !x.disabled?.includes(id),
  };
  for (const [, board] of x.boards ?? [])
    for (const t of board.tokens) migrateToken(context, t);
  for (const p of x.pages) {
    if (definition(p).composition && !p.database?.explicitOnly)
      throw Error(
        "Unsupported database format. Open the character in the previous development build to convert it first.",
      );
    if (p.database) upgrade(p.database);
  }
  return x;
}
export function prepare(x) {
  check(
    x?.pages?.length && Array.isArray(x.documents) && Array.isArray(x.boards),
    "Invalid campaign",
  );
  migrateWorld(x);
  const docs = new Map(x.documents),
    pages = new Map(x.pages.map((p) => [p.id, p]));
  const roots = x.pages.filter((p) => !p.parentId);
  check(
    roots.length === 1 &&
      roots[0].typeId === "core.campaign" &&
      pages.size === x.pages.length,
    "Select one campaign",
  );
  for (const p of x.pages) {
    check(
      typeof p.id === "string" &&
        docs.get(p.id)?.type === "doc" &&
        typeof p.title === "string",
      "Invalid page",
    );
    let q = p;
    const seen = new Set();
    while (q.parentId) {
      check(!seen.has(q.id), "Circular parent");
      seen.add(q.id);
      q = pages.get(q.parentId);
      check(q, "Missing parent");
    }
  }
  const images = new Map(x.assets);
  const boards = x.boards.map(([id, b]) => {
    check(
      id === b.id && x.pages.filter((p) => p.boardId === id).length === 1,
      "Invalid scene",
    );
    const copy = structuredClone(b);
    copy.background = images.get(copy.background) ?? copy.background;
    for (const t of copy.tokens) t.art = images.get(t.art) ?? t.art;
    parseBoard(JSON.stringify(copy));
    return [id, b];
  });
  return {
    title: roots[0].title,
    schema: x.schema ?? { fields: [], templates: [] },
    pages: x.pages,
    documents: x.pages.map((p) => [p.id, docs.get(p.id)]),
    boards,
    disabled: x.disabled ?? [],
    acl: [],
    controls: [],
    rolls: [],
    revision: 0,
  };
}
export function access(world, user, p) {
  if (user.role === "gm") return "owner";

  while (p) {
    const entries = world.acl.filter((a) => a.page === p.id);
    const grant =
      entries.find((a) => a.user === user.id) ??
      entries.find((a) => a.user === "*");
    if (grant)
      return user.role === "spectator" && grant.right !== "none"
        ? "view"
        : grant.right;

    p = world.pages.find((x) => x.id === p.parentId);
  }
  return "none";
}

export function ownsPC(w, u, p) {
  return (
    !!p &&
    u.role === "player" &&
    isType(p.typeId, "core.pc") &&
    access(w, u, p) === "owner"
  );
}
export function seesBoard(w, u, b) {
  const scene = w.pages.find((p) => p.boardId === b.id);
  if (!scene) return false;
  if (access(w, u, scene) !== "none") return true;
  const grants = w.acl.filter((a) => a.page === scene.id);
  if (
    (grants.find((a) => a.user === u.id) ?? grants.find((a) => a.user === "*"))
      ?.right === "none"
  )
    return false;
  return (
    b.id === w.present ||
    b.tokens.some(
      (t) =>
        !t.hidden &&
        !t.instance &&
        ownsPC(
          w,
          u,
          w.pages.find((p) => p.id === t.target?.objectId),
        ),
    )
  );
}
export function publicDoc(n, visible) {
  if (visible && n.type === "statistics") {
    const sources = n.attrs.sources.map((s, index) =>
      visible.has(s.page) ? s : { page: "restricted_" + index },
    );
    return { ...n, attrs: { ...n.attrs, sources } };
  }
  if (!n.content) return n;
  return {
    ...n,
    content: n.content
      .filter((c) => c.type !== "gmSection")
      .map((child) => publicDoc(child, visible)),
  };
}
// A player saves the visible document. Preserve secret subtrees, including
// nested ones, or reject an ambiguous edit instead of dropping GM content.
export function restoreSecrets(before, after) {
  const children = before?.content ?? [];
  for (const [index, node] of children.entries()) {
    if (node.type === "gmSection") {
      const next = children
        .slice(index + 1)
        .find((n) => n.type !== "gmSection");
      const dest = (after.content ??= []);
      const pos = next?.attrs?.id
        ? dest.findIndex((n) => n.attrs?.id === next.attrs.id)
        : -1;
      dest.splice(pos < 0 ? index : pos, 0, node);
    } else if (hasSecret(node)) {
      const matches = after.content?.filter(
        (n) => n.type === node.type && n.attrs?.id === node.attrs?.id,
      );
      check(matches?.length === 1, "Cannot remove a protected block");
      restoreSecrets(node, matches[0]);
    }
  }
}
export function hasSecret(n) {
  return n.type === "gmSection" || !!n.content?.some(hasSecret);
}
function canMove(world, u, id, t) {
  if (u.role === "gm") return true;
  if (t.hidden || u.role !== "player") return false;
  const override = world.controls.find(
    (a) => a.board === id && a.token === t.id,
  );
  if (override) return override.user === u.id || override.user === "*";
  if (t.instance) return false;
  const p = world.pages.find((p) => p.id === t.target?.objectId);
  return !!p && ["owner", "control"].includes(access(world, u, p));
}
// Resolve movement against current authority without touching world state.
export function movementPreview(world, user, m) {
  const board = world.boards.find(([id]) => id === m.board)?.[1];
  const token = board?.tokens.find((t) => t.id === m.token);
  if (
    !board ||
    !token ||
    !seesBoard(world, user, board) ||
    !canMove(world, user, board.id, token) ||
    ![m.x, m.y].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e7)
  )
    return;
  return { board: board.id, token: token.id, x: m.x, y: m.y };
}
function visibleToken(w, u, b, t) {
  if (u.role === "gm") return true;
  if (t.hidden) return false;
  if (!b.walls?.length && !b.fog?.length) return true;
  return (
    canMove(w, u, b.id, t) ||
    inSight(
      b,
      b.tokens.filter((x) => canMove(w, u, b.id, x)),
      t,
    )
  );
}
export function canObserveMove(world, user, m) {
  const board = world.boards.find(([id]) => id === m.board)?.[1];
  const token = board?.tokens.find((t) => t.id === m.token);
  return (
    !!token &&
    visibleToken(world, user, board, token) &&
    (user.role === "gm" ||
      (!board.walls?.length && !board.fog?.length) ||
      canMove(world, user, board.id, token)) &&
    seesBoard(world, user, board)
  );
}
export function reconcileEvents(w) {
  w.events = (w.events ?? []).filter((event) => {
    const b = w.boards.find(([id]) => id === event.board)?.[1];
    if (!b) return false;
    reconcile(event, b.tokens);
    return event.participants.length;
  });
}
export function project(w, u, members) {
  // Only actual player grants count. Explicit token control takes precedence
  // over inherited page access, just as it does for movement.
  const controlled = new Map();
  function playerControls(id, token) {
    const override = w.controls.find(
      (c) => c.board === id && c.token === token.id,
    );
    if (override) return override.user !== "gm";
    if (token.instance) return false;
    const key = token.target?.objectId;
    if (!key) return false;
    if (!members) return Object.values(w.activePC ?? {}).includes(key);
    if (!controlled.has(key)) {
      const page = w.pages.find((p) => p.id === key);
      controlled.set(
        key,
        !!page &&
          members.some(
            (member) =>
              member.role === "player" &&
              ["control", "owner"].includes(access(w, member, page)),
          ),
      );
    }
    return controlled.get(key);
  }
  const gm = u.role === "gm";
  const pages = w.pages.filter((p) => access(w, u, p) !== "none");
  const visible = new Set(pages.map((p) => p.id));
  const shells = [];
  for (const [id, b] of w.boards) {
    const scene = w.pages.find((p) => p.boardId === id);
    if (scene && !visible.has(scene.id) && seesBoard(w, u, b)) {
      const { title, typeId, revision } = scene;
      shells.push({
        id: scene.id,
        title,
        typeId,
        revision,
        boardId: id,
        boardOnly: true,
        parentId: null,
        properties: {},
        right: "view",
      });
    }
  }
  // The rendered token may be visible even when its character sheet is private.
  const docsById = new Map(w.documents);
  function visibleArt(t) {
    const doc = t.instance?.doc ?? docsById.get(t.target?.objectId);
    if (doc) {
      const safe = publicDoc(doc);
      for (const title of ["Token", "Portrait"]) {
        const src = section(safe, title)?.direct.find((n) => n.type === "image")
          ?.attrs?.src;
        if (typeof src === "string" && /^asset:[a-f0-9-]{36}$/i.test(src))
          return src;
      }
    }
    return t.art;
  }
  const boards = w.boards
    .filter(([, b]) => seesBoard(w, u, b))
    .map(([id, b]) => [
      id,
      {
        ...b,
        tokens: b.tokens
          .filter((t) => visibleToken(w, u, b, t))
          .map((t) => {
            const { name, x, y, color, size } = t;
            return {
              ...(gm
                ? t
                : {
                    id: t.id,
                    name,
                    x,
                    y,
                    color,
                    size,
                    flipped: t.flipped,
                    properties: {
                      side: ["party", "hostile", "neutral"].includes(
                        t.properties?.side,
                      )
                        ? t.properties.side
                        : t.instance
                          ? "hostile"
                          : isType(
                                w.pages.find((p) => p.id === t.target?.objectId)
                                  ?.typeId ?? "",
                                "core.pc",
                              )
                            ? "party"
                            : undefined,
                    },
                    art: visibleArt(t),
                    target:
                      !t.instance && visible.has(t.target?.objectId)
                        ? t.target
                        : undefined,
                  }),
              ...(gm
                ? {
                    playerControlled: playerControls(id, t),
                  }
                : {}),
              movable: canMove(w, u, id, t),
            };
          }),
      },
    ]);
  function projectPage(p) {
    const copy = { ...p, properties: { ...p.properties } };
    delete copy.properties["five.migrationBackup"];
    if (p.doc) {
      copy.doc = publicDoc(p.doc, new Set([...visible, p.id]));
      if (!visible.has(copy.origin) && !copy.origin?.startsWith("pkg:"))
        delete copy.origin;
    }
    if (p.database?.entries)
      copy.database = {
        ...p.database,
        entries: p.database.entries.map((e) => {
          if (
            !e.instance &&
            !visible.has(e.source) &&
            !e.source.startsWith("pkg:") &&
            !e.source.startsWith("missing:")
          )
            return { id: e.id, source: "restricted:" + e.id, values: {} };
          const values = { ...e.values };
          for (const f of p.database.localFields ?? [])
            if (f.kind === "relation" && Array.isArray(values[f.id]))
              values[f.id] = values[f.id].filter((id) => visible.has(id));
          return e.instance
            ? { ...e, values, instance: projectPage(e.instance) }
            : { ...e, values };
        }),
      };
    return copy;
  }
  const documents = w.documents
    .filter(([id]) => visible.has(id))
    .map(([id, d]) => [id, gm ? d : publicDoc(d, visible)]);
  for (const p of shells) documents.push([p.id, { type: "doc", content: [] }]);
  const fields = new Set();
  if (!gm)
    for (const page of pages) {
      for (const key of Object.keys(page.properties ?? {})) fields.add(key);
      for (const view of page.database?.views ?? []) {
        fields.add(view.sort);
        for (const column of view.columns) fields.add(column);
        for (const rule of view.rules) fields.add(rule.key);
      }
    }
  return {
    present: boards.some(([id]) => id === w.present) ? w.present : null,
    title: w.title,
    schemaRevision: w.schemaRevision ?? 0,
    schema: gm
      ? w.schema
      : {
          fields: (w.schema?.fields ?? []).filter((f) => fields.has(f.id)),
          templates: (w.schema?.templates ?? [])
            .filter((t) => pages.some((p) => p.typeId === t.id))
            .map((t) => ({ ...t, doc: { type: "doc", content: [] } })),
        },
    disabled: w.disabled,
    revision: w.revision,
    events: (w.events ?? []).flatMap((event) => {
      const board = boards.find(([id]) => id === event.board)?.[1];
      if (!board) return [];
      if (gm) return [event];
      const ids = new Set(board.tokens.map((t) => t.id));
      const participants = event.participants
        .filter((p) => ids.has(p.id))
        .map(({ id, score }) => ({ id, score }));
      return participants.length
        ? [
            {
              ...event,
              participants,
              current: ids.has(event.current) ? event.current : undefined,
            },
          ]
        : [];
    }),
    feed: (w.feed ?? [])
      .filter(
        (e) =>
          !e.board ||
          boards.some(
            ([id, b]) =>
              id === e.board &&
              (!e.token || b.tokens.some((t) => t.id === e.token)) &&
              (!e.card ||
                e.card.targets.every((x) =>
                  b.tokens.some((t) => t.id === x.id),
                )),
          ),
      )
      .filter(
        (e) =>
          e.audience === "public" ||
          (e.audience === "gm" && gm) ||
          (e.audience === "blind" && gm) ||
          (e.audience !== "blind" && e.sender === u.id) ||
          (e.audience === "whisper" && e.recipient === u.id),
      )
      .map((e) => {
        if (gm || !e.card) return e;
        const card = structuredClone(e.card);
        for (const t of card.targets) {
          if (t.instance || !visible.has(t.page)) delete t.verdict;
          delete t.instance;
          if (!visible.has(t.page)) delete t.page;
        }
        if (e.sender !== u.id || card.targets.some((t) => !t.verdict))
          delete card.deferredDamage;
        if (!visible.has(e.actor)) {
          delete card.request;
          return { ...e, actor: undefined, card };
        }
        if (e.sender !== u.id) delete card.request;
        return { ...e, card };
      }),
    rolls: w.rolls,
    boards,
    documents,
    pages: pages
      .map((p) => {
        const copy = {
          ...p,
          parentId: visible.has(p.parentId) ? p.parentId : null,
          right: access(w, u, p),
        };
        return gm ? copy : projectPage(copy);
      })
      .concat(shells),
    ...(gm ? { acl: w.acl, controls: w.controls } : {}),
  };
}
// Text patches never replace block types, links, image sources or document attributes.
export function updateDocument(before, after, visible) {
  function visit(a, b) {
    if (equal(a, b)) return;
    check(a && b && a.type === b.type, "Invalid block");
    if (a.type === "text") {
      check(typeof b.text === "string");
      a.text = b.text;
      return;
    }
    if (a.type === "inventory") {
      const valid = new Set([...visible, ...a.attrs.rows.map((r) => r.id)]);
      check(
        Array.isArray(b.attrs.rows) &&
          b.attrs.rows.every(
            (r) =>
              valid.has(r.id) &&
              Number.isSafeInteger(r.quantity) &&
              r.quantity > 0 &&
              typeof r.equipped === "boolean",
          ),
      );
      a.attrs.rows = b.attrs.rows.map(({ id, quantity, equipped }) => ({
        id,
        quantity,
        equipped,
      }));
      return;
    }
    const ac = a.content ?? [],
      bc = b.content ?? [];
    if (
      a.type === "paragraph" &&
      [...ac, ...bc].every((n) => n.type === "text") &&
      bc.length <= 1 &&
      ac.length <= 1
    ) {
      if (bc.length) check(typeof bc[0].text === "string");
      if (!bc.length) a.content = [];
      else a.content = [{ ...(ac[0] ?? { type: "text" }), text: bc[0].text }];
      return;
    }
    check(ac.length === bc.length, "Unsupported structural change");
    ac.forEach((n, i) => visit(n, bc[i]));
  }
  visit(before, after);
}
export function apply(w, u, m, users) {
  const gm = u.role === "gm",
    p = w.pages.find((x) => x.id === m.page);
  const board = w.boards.find(([id]) => id === m.board)?.[1];
  const token = board?.tokens.find((t) => t.id === m.token);
  const sheets = {
    docs: new Map(w.documents),
    pages: new Map(w.pages.map((p) => [p.id, p])),
    enabled: (id) => !w.disabled?.includes(id),
  };
  function saveSheet(p, t, data) {
    if (t?.instance) {
      if (embedded(t.instance)) writeSheet(sheets, t.instance, data);
      t.instance.properties = data.properties;
      board.versionCounter = (board.versionCounter ?? 0) + 1;
    } else {
      writeSheet(sheets, p, data);
      p.revision++;
      p.updatedBy = u.id;
      p.updatedAt = Date.now();
    }
  }
  if (m.op === "ink") {
    check(
      board &&
        seesBoard(w, u, board) &&
        u.role === "player" &&
        m.edit &&
        typeof m.edit === "object" &&
        ("add" in m.edit ||
          typeof m.edit.remove === "string" ||
          m.edit.clear === true) &&
        editInk(board, m.edit, u.id),
      "Drawing unavailable or scene full",
    );
    board.versionCounter = (board.versionCounter ?? 0) + 1;
    return;
  }
  if (m.op === "rollDamage") {
    const entry = w.feed?.find((e) => e.id === m.entry);
    // Use the same visibility rules as chat. Never accept formulas from clients.
    check(
      entry?.card &&
        (gm ||
          (u.role === "player" &&
            entry.sender === u.id &&
            w.pages.some(
              (page) => page.id === entry.actor && ownsPC(w, u, page),
            ))),
    );
    check(
      project(w, u, users).feed.some(
        (e) => e.id === entry.id && e.card?.deferredDamage,
      ),
    );
    rollDeferredDamage(entry.card);
  } else if (m.op === "applyEffect") {
    const entry = w.feed?.find((e) => e.id === m.entry);
    check(gm && entry?.card && entry.board === m.board && board && token);
    check(
      ["public", "gm", "blind"].includes(entry.audience) ||
        entry.sender === u.id ||
        entry.recipient === u.id,
    );
    const p =
      embedded(token.instance) ??
      w.pages.find((p) => p.id === token.target?.objectId);
    check(p);
    const data = token.instance
      ? { ...p, properties: token.instance.properties }
      : readSheet(sheets, p);
    applyEffect(entry.card, token, data, m.half === true);
    saveSheet(p, token, data);
  } else if (m.op === "event") {
    check(board && seesBoard(w, u, board) && m.command);
    const before = w.events?.find((e) => e.board === board.id);
    const after = transition(
      before,
      board.id,
      board.tokens,
      m.command,
      gm,
      (t) => canMove(w, u, board.id, t),
      (t) => {
        const p =
          embedded(t.instance) ??
          w.pages.find((p) => p.id === t.target?.objectId);
        return w.disabled?.includes("five.revised")
          ? 0
          : initiative(
              t,
              p ? readSheet({ docs: new Map(w.documents) }, p) : undefined,
            );
      },
    );
    w.events = (w.events ?? []).filter((e) => e !== before);
    if (after) w.events.push(after);
    if (["roll", "fill"].includes(m.command.action)) {
      for (const row of after.participants) {
        if (
          m.command.action === "roll"
            ? row.id !== m.command.token
            : before.participants.find((p) => p.id === row.id)?.score !==
              undefined
        )
          continue;
        const t = board.tokens.find((t) => t.id === row.id);
        (w.feed ??= []).push({
          id: randomUUID(),
          at: Date.now(),
          kind: "roll",
          board: board.id,
          token: t.id,
          who: t.name,
          sender: u.id,
          dice: u.dice,
          finish: u.finish,
          caption: "Initiative",
          audience: t.hidden ? "gm" : "public",
          roll: {
            label: "1d20" + (row.bonus > 0 ? "+" : "") + (row.bonus || ""),
            values: [row.die],
            total: row.score,
          },
        });
      }
      w.feed = w.feed.slice(-500);
    }
    const text = announcement(before, after);
    if (text) {
      (w.feed ??= []).push({
        id: randomUUID(),
        at: Date.now(),
        kind: "event",
        board: board.id,
        who: "Combat",
        text,
        audience: "public",
      });
      if (w.feed.length > 500) w.feed.shift();
    }
  } else if (m.op === "create") {
    check(
      u.role !== "spectator" &&
        typeof m.title === "string" &&
        m.title.trim() &&
        m.title.length <= 60 &&
        (!m.scene || gm),
    );
    const id = randomUUID(),
      now = Date.now(),
      root = gm
        ? w.pages.find((q) => !q.parentId)
        : (w.pages.find(
            (q) => q.id === w.activePC?.[u.id] && ownsPC(w, u, q),
          ) ?? w.pages.find((q) => ownsPC(w, u, q)));
    check(root);
    const page = {
      id,
      title: m.title,
      typeId: m.scene ? "table.scene" : "core.page",
      parentId: root.id,
      properties: {},
      createdBy: u.id,
      updatedBy: u.id,
      revision: 0,
      createdAt: now,
      updatedAt: now,
    };
    if (m.scene) {
      const b = newBoard();
      b.name = page.title;
      page.boardId = b.id;
      w.boards.push([b.id, b]);
    }
    w.pages.push(page);
    w.documents.push([
      id,
      {
        type: "doc",
        content: [
          { type: "paragraph", attrs: { id: randomUUID() }, content: [] },
        ],
      },
    ]);
    w.acl.push(
      { page: id, user: "*", right: "none" },
      { page: id, user: u.id, right: "owner" },
    );
  } else if (m.op === "share") {
    check(
      gm &&
        p &&
        (m.user === "*" || users.some((a) => a.id === m.user)) &&
        [...rights, "inherit"].includes(m.right),
    );
    w.acl = w.acl.filter((a) => a.page !== p.id || a.user !== m.user);
    if (m.right !== "inherit")
      w.acl.push({ page: p.id, user: m.user, right: m.right });
  } else if (m.op === "assign") {
    check(
      gm &&
        token &&
        (["*", "gm", "inherit"].includes(m.user) ||
          users.some((a) => a.id === m.user && a.role === "player")),
    );
    w.controls = w.controls.filter(
      (a) => a.board !== board.id || a.token !== token.id,
    );
    if (m.user !== "inherit")
      w.controls.push({ board: board.id, token: token.id, user: m.user });
  } else if (m.op === "moveGroup") {
    check(
      board &&
        seesBoard(w, u, board) &&
        Array.isArray(m.from) &&
        m.from.length &&
        m.from.length <= board.tokens.length &&
        new Set(m.from.map((t) => t.id)).size === m.from.length,
    );
    const group = m.from.map((p) => {
      const t = board.tokens.find((t) => t.id === p.id);
      check(
        t && t.x === p.x && t.y === p.y && canMove(w, u, board.id, t),
        "Selection changed or cannot move",
      );
      return t;
    });
    check(
      Number.isFinite(m.dx) &&
        Number.isFinite(m.dy) &&
        translate(group, m.dx, m.dy, () => true),
    );
    board.versionCounter = (board.versionCounter ?? 0) + 1;
  } else if (m.op === "move") {
    check(token && seesBoard(w, u, board) && canMove(w, u, board.id, token));
    check(
      [m.x, m.y].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e7),
      "Invalid position",
    );
    board.versionCounter = (board.versionCounter ?? 0) + 1;
    if (m.flipped !== undefined) {
      check(typeof m.flipped === "boolean");
      token.flipped = m.flipped;
    }
    token.x = m.x;
    token.y = m.y;
  } else if (m.op === "remove") {
    check(gm && token);
    board.versionCounter = (board.versionCounter ?? 0) + 1;
    board.tokens.splice(board.tokens.indexOf(token), 1);
    reconcileEvents(w);
    w.controls = w.controls.filter(
      (a) => a.board !== board.id || a.token !== m.token,
    );
  } else if (m.op === "place") {
    check(gm && board && p && !p.boardId);
    board.versionCounter = (board.versionCounter ?? 0) + 1;
    board.tokens.push({
      id: randomUUID(),
      name: p.title.slice(0, 60),
      target: { objectId: p.id },
      x: board.tokens.length * board.grid.step,
      y: 0,
      size: 1,
      art: "",
      color: "#85efcd",
    });
  } else if (m.op === "edit") {
    check(p && ["owner", "edit"].includes(access(w, u, p)));
    check(m.base === p.revision, "Page changed elsewhere. Reopen and retry.");
    const doc = w.documents.find(([id]) => id === p.id)[1];
    check(gm || !hasSecret(doc));
    updateDocument(
      doc,
      m.doc,
      w.pages.filter((q) => access(w, u, q) !== "none").map((q) => q.id),
    );
    if (m.title !== undefined) {
      check(
        typeof m.title === "string" && m.title.trim() && m.title.length <= 60,
      );
      p.title = m.title;
    }
    p.revision++;
    p.updatedBy = u.id;
    p.updatedAt = Date.now();
  } else if (m.op === "chat" || m.op === "roll" || m.op === "action") {
    check(["gm", "player"].includes(u.role));
    const audience = m.audience ?? "public";
    check(["public", "gm", "self", "blind", "whisper"].includes(audience));
    const entry = {
      id: randomUUID(),
      at: Date.now(),
      sender: u.id,
      who: u.display || u.name,
      dice: u.dice,
      finish: u.finish,
      audience,
      kind: m.op,
    };
    if (audience === "whisper") {
      const recipient = users.find(
        (a) => a.id === m.recipient && a.role !== "spectator",
      );
      check(recipient, "Unknown recipient");
      entry.recipient = recipient.id;
      entry.to = recipient.name;
    }
    if (m.actor) {
      const actor =
        gm && embedded(token?.instance)?.id === m.actor
          ? token.instance
          : w.pages.find((p) => p.id === m.actor);
      check(actor && (gm || ownsPC(w, u, actor)));
      entry.actor = actor.id;
      entry.who = actor.title;
    }
    if (m.op === "roll" && m.token) {
      check(
        token &&
          seesBoard(w, u, board) &&
          (token.target?.objectId === entry.actor ||
            token.instance?.id === entry.actor) &&
          (gm || (!token.hidden && !token.instance)),
      );
      entry.token = token.id;
      entry.board = board.id;
      entry.who = token.name;
      if (token.hidden) entry.audience = "self";
    }
    if (m.op === "action") {
      if (m.castId !== undefined) {
        check(
          typeof m.castId === "string" &&
            m.castId.length > 0 &&
            m.castId.length <= 64,
        );
        if (w.feed?.some((e) => e.sender === u.id && e.castId === m.castId))
          return;
        entry.castId = m.castId;
      }
      const actor =
        gm && embedded(token?.instance)?.id === m.actor
          ? token.instance
          : w.pages.find((p) => p.id === m.actor);
      check(actor && (gm || ownsPC(w, u, actor)));
      check(!m.board || (board && seesBoard(w, u, board)));
      check(
        !m.token ||
          (token &&
            (token.target?.objectId === actor.id ||
              token.instance?.id === actor.id) &&
            (gm || (!token.hidden && !token.instance))),
      );
      const authorized = gm
        ? sheets
        : { enabled: sheets.enabled, pages: new Map(), docs: new Map() };
      function authorize(id) {
        const page = sheets.pages.get(id);
        if (!page || (!gm && access(w, u, page) === "none")) return;
        if (!authorized.pages.has(id)) {
          authorized.pages.set(id, page);
          authorized.docs.set(id, publicDoc(sheets.docs.get(id)));
        }
        return page;
      }
      const read = (id) => {
        const p = authorize(id);
        if (!p) return;
        if (!gm) for (const e of p.database?.entries ?? []) authorize(e.source);
        return readSheet(authorized, p);
      };
      const data = token?.instance
        ? sheetData(sheets, actor, token)
        : read(actor.id);
      const visibleBoard = board && {
        ...board,
        tokens: board.tokens.filter((t) => gm || !t.hidden),
      };
      const result = execute(
        {
          actor: data,
          token,
          board: visibleBoard,
          read,
          resolveTarget: (id) => {
            const target = w.pages.find((p) => p.id === id);
            return (
              target &&
              (target.database?.explicitOnly
                ? read(id)
                : readSheet(sheets, target))
            );
          },
          enabled: (id) => !w.disabled?.includes(id),
          event: w.events?.find((e) => e.board === board?.id),
        },
        m,
      );
      if (result.changed) saveSheet(actor, token, data);
      entry.card = result.card;
      entry.token = token?.id;
      entry.board = board?.id;
      entry.who = token?.name ?? actor.title;
      if (
        gm &&
        (token?.hidden ||
          result.card.targets.some(
            (x) => board.tokens.find((t) => t.id === x.id)?.hidden,
          ))
      )
        entry.audience = "self";
    } else if (m.op === "roll" && m.v5) {
      const actor = w.pages.find((page) => page.id === entry.actor);
      check(actor?.typeId === vampire && !m.token && sheets.enabled(v5));
      const data = readSheet(sheets, actor);
      const { changed, ...result } = testV5(data, m.v5);
      if (changed) saveSheet(actor, undefined, data);
      Object.assign(entry, result);
    } else if (m.op === "chat") {
      check(
        typeof m.text === "string" && m.text.trim() && m.text.length <= 2000,
        "Invalid message",
      );
      entry.text = m.text.trim();
      entry.emote = m.emote === true;
    } else {
      check([0, 1, -1].includes(m.mode ?? 0));
      if (m.caption) {
        check(typeof m.caption === "string" && m.caption.length <= 150);
        entry.caption = m.caption;
      }
      check(
        u.role !== "spectator" &&
          typeof m.expr === "string" &&
          m.expr.length < 32,
      );
      const r = rollMode(m.expr, m.mode);
      entry.roll = r;
      if (entry.audience === "public" && !entry.token)
        w.rolls.unshift({ who: entry.who, ...r });
      w.rolls.length = Math.min(w.rolls.length, 30);
    }
    (w.feed ??= []).push(entry);
    if (w.feed.length > 500) w.feed.shift();
  } else throw Error("Unknown action");
  w.revision++;
}
