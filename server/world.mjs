import "../src/packages/revised.ts";
import { readSheet } from "../src/sections.ts";
import {
  transition,
  initiative,
  reconcile,
  announcement,
} from "../src/events.ts";
import { isType } from "../src/packages/policy.ts";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual as equal } from "node:util";
import { newBoard, parseBoard } from "../src/model.ts";
import { rollMode } from "../src/dice.ts";
export const check = (condition, message = "Access denied") => {
  if (!condition) throw Error(message);
};
export const rights = ["none", "view", "control", "edit", "owner"];
export function prepare(x) {
  check(
    x?.pages?.length && Array.isArray(x.documents) && Array.isArray(x.boards),
    "Invalid campaign",
  );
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
        ownsPC(
          w,
          u,
          w.pages.find((p) => p.id === t.target?.objectId),
        ),
    )
  );
}
export function publicDoc(n) {
  if (!n.content) return n;
  return {
    ...n,
    content: n.content.filter((c) => c.type !== "gmSection").map(publicDoc),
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
export function canObserveMove(world, user, m) {
  const board = world.boards.find(([id]) => id === m.board)?.[1];
  const token = board?.tokens.find((t) => t.id === m.token);
  return (
    !!token &&
    (user.role === "gm" || !token.hidden) &&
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
export function project(w, u) {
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
  const boards = w.boards
    .filter(([, b]) => seesBoard(w, u, b))
    .map(([id, b]) => [
      id,
      {
        ...b,
        tokens: b.tokens
          .filter((t) => gm || !t.hidden)
          .map((t) => {
            const { name, x, y, color, size, art } = t;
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
                    art,
                    target: visible.has(t.target?.objectId)
                      ? t.target
                      : undefined,
                  }),
              movable: canMove(w, u, id, t),
            };
          }),
      },
    ]);
  const documents = w.documents
    .filter(([id]) => visible.has(id))
    .map(([id, d]) => [id, gm ? d : publicDoc(d)]);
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
              (!e.token || b.tokens.some((t) => t.id === e.token)),
          ),
      )
      .filter(
        (e) =>
          e.audience === "public" ||
          (e.audience === "gm" && gm) ||
          (e.audience === "blind" && gm) ||
          (e.audience !== "blind" && e.sender === u.id) ||
          (e.audience === "whisper" && e.recipient === u.id),
      ),
    rolls: w.rolls,
    boards,
    documents,
    pages: pages
      .map((p) => ({
        ...p,
        parentId: visible.has(p.parentId) ? p.parentId : null,
        right: access(w, u, p),
      }))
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
  if (m.op === "event") {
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
        const p = w.pages.find((p) => p.id === t.target?.objectId);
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
  } else if (m.op === "chat" || m.op === "roll") {
    check(["gm", "player"].includes(u.role));
    const audience = m.audience ?? "public";
    check(["public", "gm", "self", "blind", "whisper"].includes(audience));
    const entry = {
      id: randomUUID(),
      at: Date.now(),
      sender: u.id,
      who: u.display || u.name,
      dice: u.dice,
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
      const actor = w.pages.find((a) => a.id === m.actor);
      check(actor && (gm || ownsPC(w, u, actor)));
      entry.actor = actor.id;
      entry.who = actor.title;
    }
    if (m.op === "chat") {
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
      if (audience === "public") w.rolls.unshift({ who: entry.who, ...r });
      w.rolls.length = Math.min(w.rolls.length, 30);
    }
    (w.feed ??= []).push(entry);
    if (w.feed.length > 500) w.feed.shift();
  } else throw Error("Unknown action");
  w.revision++;
}
