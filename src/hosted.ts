import { install, type Schema } from "./catalog";
import { notify, syncBoard } from "./tabletop";
import { connectTray } from "./tray";
import { packages } from "./packages/registry";
import { type BoardData } from "./model";
import { Workspace, assets } from "./storage";
import type { Page, Doc } from "./packages/registry";

import "./hosted.css";

type Member = { name: string; id: string; role: string };
type Shared = Page & { right: string };
type State = {
  pages: Shared[];
  documents: [string, Doc][];
  boards: [string, BoardData][];
  title: string;
  schema?: Schema;
  schemaRevision: number;
  disabled: string[];
  rolls: { who: string; label: string; total: number; values: number[] }[];
  acl: { page: string; user: string; right: string }[];
  controls: { board: string; token: string; user: string }[];
};
function el<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  text = "",
  cls = "",
) {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  host.append(n);
  return n;
}
function button(h: HTMLElement, label: string, fn: () => void) {
  const b = el(h, "button", label);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function field(h: HTMLElement, label: string, type = "text") {
  const input = el(h, "input");
  input.type = type;
  input.placeholder = label;
  input.ariaLabel = label;
  return input;
}
function select(h: HTMLElement, label: string, entries: string[][]) {
  const s = el(h, "select");
  s.ariaLabel = label;
  for (const [v, l] of entries) s.add(new Option(l ?? v, v));
  return s;
}
function link(token: string) {
  return location.origin + "/#join=" + token;
}
function go(url: string) {
  location.assign(url);
  if (location.hash.startsWith("#join=")) location.reload();
}
export function hostMenu(host: HTMLElement, w: Workspace) {
  const panel = el(host, "details", "", "serverMenu");
  el(panel, "summary", "Multiplayer · Join or host");
  const join = el(panel, "div"),
    address = field(join, "Server URL or personal invite link");
  button(join, "Join server", () => {
    try {
      const u = new URL(address.value);
      if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
        throw Error();
      go(u.href);
    } catch {
      address.setCustomValidity("Enter a full HTTP or HTTPS URL");
      address.reportValidity();
      address.oninput = () => address.setCustomValidity("");
    }
  });
  const bar = el(panel, "div"),
    choice = select(
      bar,
      "Local campaign",
      w.campaigns.map((p) => [p.id, p.title]),
    );
  button(bar, "Export for hosting", () => {
    if (!choice.value) return;
    const a = document.createElement("a");
    a.download = "campaign.gummer.json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(w.campaignSnapshot(choice.value))], {
        type: "application/json",
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  const note = el(
    panel,
    "small",
    "To host a local copy, export it and open your Gummer server URL. Keep campaign files and GM links private.",
  );
  if (!location.protocol.startsWith("http")) return;
  void fetch("/api/status")
    .then((r) => r.json())
    .then((info) => {
      if (info.gummer !== 1) return;
      note.textContent =
        "Headless server available. Host the selected campaign or upload a campaign export. This creates an independent copy.";
      const row = el(panel, "div"),
        key = field(row, "Server admin key", "password"),
        file = field(row, "Campaign export", "file");
      file.accept = ".json";
      const msg = el(panel, "small");
      const start = button(row, "Host campaign", async () => {
        start.disabled = true;
        try {
          const data = file.files?.[0]
            ? await file.files[0].text()
            : JSON.stringify(w.campaignSnapshot(choice.value));
          const response = await fetch("/api/host", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + key.value,
            },
            body: data,
          });
          const answer = await response.json();
          if (!answer.token) throw Error(answer.error || "Upload failed");
          key.value = "";
          go(link(answer.token));
        } catch (e) {
          msg.textContent = String(e);
          start.disabled = false;
        }
      });
    })
    .catch(() => {});
}

type Scene = BoardData & { versionCounter?: number };
export function joinHosted(w: Workspace, refresh: (full: boolean) => void) {
  const token = location.hash.slice(6);
  const root = el(document.body, "div", "", "live");
  const header = el(root, "div", "", "liveHeader");
  const title = el(header, "b", "Connecting to Gummer…");
  const login = el(header, "div"),
    password = field(login, "Password if set", "password");
  const join = button(login, "Connect", connect);
  password.onkeydown = (e) => {
    if (e.key === "Enter") connect();
  };
  button(header, "Leave", () => location.replace("/"));
  const feedback = el(header, "small");
  const session = button(document.getElementById("bar")!, "Session", panel);
  session.id = "session";
  const share = button(document.getElementById("sub")!, "Share", () =>
    permissions(w.active as Shared),
  );
  share.id = "sharePage";
  let socket: WebSocket,
    state: State,
    me: Member,
    users: Member[] = [],
    online: string[] = [],
    seq = 0,
    started = false;
  let conflict: Blob | undefined;
  let sessionKey = "",
    dirtySchema = false,
    timer = 0,
    flight = 0,
    rollSeq = 0,
    failed = false;
  const bases = new Map<string, number | null>();
  const dirtyPages = new Set<string>(),
    dirtyBoards = new Set<string>(),
    sending = new Set<string>();
  let known = new Set<string>();
  const hasWork = () =>
    !!(dirtySchema || dirtyPages.size || dirtyBoards.size || flight);
  function send(data: Record<string, unknown>) {
    if (socket.readyState !== 1 || !me) {
      notify("Reconnect to save");
      return 0;
    }
    const msg = JSON.stringify({ ...data, seq: ++seq });
    if (msg.length > 63000000) {
      notify("Change too large. Reduce the image size.");
      return 0;
    }
    socket.send(msg);
    return seq;
  }
  function flush() {
    if (flight || failed || !hasWork()) return;
    const pages = [...dirtyPages].map((key) => ({
      key,
      base: bases.has(key)
        ? bases.get(key)
        : (state.pages.find((p) => p.id === key)?.revision ?? null),
      page: w.pages.get(key),
      doc: w.docs.get(key),
    }));
    const boards = [...dirtyBoards].map((key) => {
      const prior = state.boards.find(([id]) => id === key)?.[1] as
        Scene | undefined;
      return {
        key,
        base: bases.has(key)
          ? bases.get(key)
          : prior
            ? (prior.versionCounter ?? 0)
            : null,
        data: w.boards.get(key),
      };
    });
    const refs = new Set(
      JSON.stringify([pages, boards, dirtySchema ? w.schema : null]).match(
        /asset:[a-f0-9-]{36}/gi,
      ) ?? [],
    );
    const images = [...assets].filter(([id]) => refs.has(id) && !known.has(id));
    flight = send({
      op: "patch",
      pages,
      boards,
      assets: images,
      ...(dirtySchema
        ? {
            schema: w.schema,
            schemaBase: bases.get("schema") ?? state.schemaRevision ?? 0,
          }
        : {}),
    });
    if (!flight) {
      w.status("Save interrupted");
      return;
    }
    for (const id of [...dirtyPages, ...dirtyBoards]) sending.add(id);
    if (dirtySchema) sending.add("schema");
    bases.clear();
    dirtyPages.clear();
    dirtyBoards.clear();
    dirtySchema = false;
  }
  function queue() {
    if (!hasWork()) return;
    w.status("Saving…");
    clearTimeout(timer);
    timer = window.setTimeout(flush, 100);
  }
  function roll(expr: string, mode = 0) {
    rollSeq = send({ op: "roll", expr, mode });
  }
  function control(board: string, token: string) {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "h3", "Token control");
    const owner = select(d, "Token control", [
      ["inherit", "Use page control"],
      ["gm", "GM only"],
      ["*", "All players"],
      ...users.filter((u) => u.role === "player").map((u) => [u.id, u.name]),
    ]);
    owner.value =
      state.controls.find((c) => c.board === board && c.token === token)
        ?.user ?? "inherit";
    button(d, "Apply", () => {
      send({ op: "assign", board, token, user: owner.value });
      d.close();
    });
    button(d, "Cancel", () => d.close());
    d.onclose = () => d.remove();
    d.showModal();
  }
  function panel() {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "h3", state.title);
    el(d, "p", me.name + " · " + me.role + " · Online: " + online.join(", "));
    if (w.referee) {
      button(d, "People & invites", () => {
        d.close();
        manage();
      });
      button(d, "GM link", () => {
        d.close();
        showLink(
          link(token),
          "Bookmark this private GM link. Never send it to players.",
        );
      });
      if (conflict)
        button(d, "Download unsaved copy", () => {
          const a = document.createElement("a");
          a.download = "gummer-conflict.json";
          a.href = URL.createObjectURL(conflict!);
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        });
      button(d, "Export campaign", () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([JSON.stringify(w.campaignSnapshot(w.scope!))]),
        );
        a.download = "campaign.gummer.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
      el(d, "h4", "Packages");
      for (const pkg of packages.values()) {
        const label = el(d, "label", pkg.id);
        const c = el(label, "input");
        c.type = "checkbox";
        c.checked = w.enabled(pkg.id);
        c.disabled = pkg.id === "gummer.standard";
        c.onchange = () => {
          const disabled = new Set(state.disabled);
          if (c.checked) disabled.delete(pkg.id);
          else disabled.add(pkg.id);
          send({ op: "patch", disabled: [...disabled] });
          d.close();
        };
      }
    }
    el(d, "h4", "Shared rolls");
    for (const r of state.rolls.slice(0, 10))
      el(d, "p", r.who + " · " + r.label + " → " + r.total);
    button(d, "Leave session", () => location.replace("/"));
    button(d, "Done", () => d.close());
    d.onclose = () => d.remove();
    d.showModal();
  }
  function closeDialogs() {
    document
      .querySelectorAll<HTMLDialogElement>("dialog[open]")
      .forEach((d) => d.close());
  }
  function setup() {
    w.user = me.id;
    sessionKey = "gummer.layout." + me.id;
    try {
      Object.assign(
        w.layout,
        JSON.parse(localStorage.getItem(sessionKey) ?? "{}"),
      );
    } catch {}
    w.remote = {
      gm: me.role === "gm",
      get busy() {
        return hasWork();
      },
      control,
      roll,
      move(board, token, x, y) {
        send({ op: "move", board, token, x, y });
      },
      save(batch) {
        try {
          localStorage.setItem(sessionKey, JSON.stringify(w.layout));
        } catch {}
        for (const [kind, key] of batch) {
          if (!sending.has(key) && !bases.has(key)) {
            if (kind === "pages")
              bases.set(
                key,
                state.pages.find((p) => p.id === key)?.revision ?? null,
              );
            if (kind === "boards") {
              const scene = state.boards.find(([id]) => id === key)?.[1] as
                Scene | undefined;
              bases.set(key, scene ? (scene.versionCounter ?? 0) : null);
            }
          }
          if (kind === "pages") dirtyPages.add(key);
          if (kind === "boards") dirtyBoards.add(key);
          if (kind === "definitions" && w.referee) {
            if (!dirtySchema && !sending.has("schema"))
              bases.set("schema", state.schemaRevision ?? 0);
            dirtySchema = true;
          }
        }
        queue();
      },
    };
    connectTray(roll);
    share.hidden = !w.referee;
    document.body.dataset.role = me.role;
  }
  function receive(next: State, ack?: number) {
    const own = !!ack && ack === flight;
    if (own) {
      for (const key of sending) {
        if (dirtyPages.has(key))
          bases.set(
            key,
            next.pages.find((p) => p.id === key)?.revision ?? null,
          );
        if (dirtyBoards.has(key)) {
          const scene = next.boards.find(([id]) => id === key)?.[1] as
            Scene | undefined;
          bases.set(key, scene ? (scene.versionCounter ?? 0) : null);
        }
        if (key === "schema" && dirtySchema)
          bases.set(key, next.schemaRevision);
      }
      flight = 0;
      sending.clear();
    }
    let full =
      !started ||
      failed ||
      JSON.stringify(state?.disabled) !== JSON.stringify(next.disabled);
    const changedSchema =
      !state || state.schemaRevision !== next.schemaRevision;
    if (
      !dirtySchema &&
      !sending.has("schema") &&
      next.schema &&
      (changedSchema || failed || !w.referee)
    ) {
      w.schema = structuredClone(next.schema);
      for (const t of w.schema.templates) install(t);
    }
    const docs = new Map(next.documents),
      ids = new Set(next.pages.map((p) => p.id));
    const previous = new Map(state?.pages.map((p) => [p.id, p]));
    for (const [id] of w.pages)
      if (!ids.has(id) && !dirtyPages.has(id) && !sending.has(id)) {
        w.pages.delete(id);
        w.docs.delete(id);
        full = true;
        closeDialogs();
      }
    let pagesChanged = false;
    for (const p of next.pages) {
      const old = previous.get(p.id);
      if (old && old.right !== p.right) {
        full = true;
        closeDialogs();
      }
      if (dirtyPages.has(p.id) || sending.has(p.id)) continue;
      const remote =
        !own &&
        (!old || old.revision !== p.revision || old.parentId !== p.parentId);
      if (remote) pagesChanged = true;
      if (remote && p.id === w.layout.active) {
        full = true;
        if (started) closeDialogs();
      }
      if (
        remote &&
        started &&
        document.querySelector(".folio")?.getAttribute("data-page") === p.id
      )
        closeDialogs();
      const copy = structuredClone(p),
        existing = w.pages.get(p.id);
      if (existing) {
        for (const k of Object.keys(existing))
          if (!(k in copy)) Reflect.deleteProperty(existing, k);
        Object.assign(existing, copy);
      } else w.pages.set(p.id, copy);
      if (remote || failed || !w.docs.has(p.id))
        w.docs.set(p.id, structuredClone(docs.get(p.id)!));
    }
    const boardIds = new Set(next.boards.map(([id]) => id));
    for (const id of w.boards.keys())
      if (!boardIds.has(id) && !dirtyBoards.has(id) && !sending.has(id))
        w.boards.delete(id);
    for (const [id, b] of next.boards) {
      if (dirtyBoards.has(id) || sending.has(id)) continue;
      const changed = JSON.stringify(w.boards.get(id)) !== JSON.stringify(b);
      w.boards.set(id, structuredClone(b));
      if (!full && ((!own && changed) || pagesChanged)) syncBoard(id);
    }
    const prevRoll = state?.rolls[0];
    state = next;
    if (!w.pages.size) {
      document.getElementById("workspace")!.hidden = true;
      header.hidden = false;
      title.textContent = "Waiting for a shared page";
      if (me.role === "player" && !header.querySelector(".newNote"))
        button(header, "New note · you + GM", () =>
          send({ op: "create", title: "My notes" }),
        ).className = "newNote";
      started = false;
      return;
    }
    header.hidden = true;
    if (!started || !w.active) {
      const campaign = w.campaigns[0];
      if (w.referee && campaign) w.enterCampaign(campaign.id);
      else {
        w.scope = undefined;
        if (!w.active) {
          w.layout.active = (
            next.pages.find((p) => p.boardId) ?? next.pages[0]
          ).id;
          w.layout.tabletop = !!w.pages.get(w.layout.active)?.boardId;
          w.layout.tabs = [w.layout.active];
        }
      }
      full = true;
    }
    (w.layout.disabled ??= {})[w.scope ?? ""] = next.disabled;
    if (!w.tabletopEnabled || !w.active.boardId) w.layout.tabletop = false;
    w.layout.tabs = w.layout.tabs.filter((id) => w.pages.has(id));
    if (!w.layout.tabs.includes(w.active.id)) w.layout.tabs.push(w.active.id);
    session.textContent = "Session · " + online.length;
    document.title = state.title + " · Gummer";
    document.getElementById("workspace")!.hidden = false;
    if (pagesChanged && w.active.database) full = true;
    if (full || own || pagesChanged) refresh(full);
    if (pagesChanged && !full)
      window.dispatchEvent(new Event("property-update"));
    if (
      started &&
      next.rolls[0] &&
      (ack === rollSeq ||
        JSON.stringify(prevRoll) !== JSON.stringify(next.rolls[0]))
    ) {
      const r = next.rolls[0],
        msg =
          r.who +
          " · " +
          r.label +
          " [" +
          r.values.join(", ") +
          "] → " +
          r.total;
      const out =
        document.querySelector(".folio .f-result") ??
        document.getElementById("outcome");
      if (out && ack === rollSeq) out.textContent = msg;
      else notify(msg);
    }
    started = true;
    failed = false;
    if (!hasWork()) w.status("Saved online");
    else queue();
  }
  function connect() {
    if (socket && socket.readyState < 2) return;
    join.disabled = true;
    socket = new WebSocket(location.origin.replace(/^http/, "ws") + "/live");
    socket.onopen = () =>
      socket.send(
        JSON.stringify({ op: "join", token, password: password.value }),
      );
    socket.onclose = (e) => {
      join.disabled = false;
      login.hidden = false;
      header.hidden = false;
      title.textContent = "Disconnected";
      closeDialogs();
      document.getElementById("workspace")!.hidden = true;
      if (e.code === 4003) {
        feedback.textContent ||= "Access revoked or invalid link";
        return;
      }
      if (hasWork()) {
        feedback.textContent =
          "Save interrupted. Reload to restore the server copy.";
        return;
      }
      started = false;
      setTimeout(connect, 2200);
    };
    socket.onmessage = (e) => {
      const packet = JSON.parse(e.data);
      if (packet.error) {
        feedback.textContent = packet.error;
        notify(packet.error);
        if (!me) return;
        if (packet.rejected === flight) {
          if (w.referee && w.scope) {
            conflict = new Blob([JSON.stringify(w.campaignSnapshot(w.scope))]);
            notify("Save rejected. Download the unsaved copy from Session.");
          }
          flight = 0;
          bases.clear();
          dirtyPages.clear();
          dirtyBoards.clear();
          sending.clear();
          dirtySchema = false;
          failed = true;
          closeDialogs();
        }
        return;
      }
      if (packet.invite) {
        showLink(
          link(packet.invite),
          "Send this private link to the invited person.",
        );
        return;
      }
      if (packet.move) {
        const m = packet.move;
        for (const board of [
          state.boards.find(([id]) => id === m.board)?.[1],
          w.boards.get(m.board),
        ] as (Scene | undefined)[]) {
          const t = board?.tokens.find((t) => t.id === m.token);
          if (board && t) {
            t.x = m.x;
            t.y = m.y;
            board.versionCounter = (board.versionCounter ?? 0) + 1;
          }
        }
        if (!packet.ack) syncBoard(m.board);
        return;
      }
      login.hidden = true;
      feedback.textContent = "";
      me = packet.me;
      users = packet.users;
      online = packet.online;
      if (!w.remote) setup();
      for (const id of known) if (!packet.keep.includes(id)) assets.delete(id);
      known = new Set(packet.keep);
      for (const [id, value] of packet.assets) assets.set(id, value);
      receive(packet.state, packet.ack);
    };
  }
  function showLink(value: string, label: string) {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "p", label);
    const input = field(d, "Private link");
    input.readOnly = true;
    input.value = value;
    button(d, "Copy", async () => {
      input.select();
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        input.select();
      }
    });
    button(d, "Done", () => d.close());
    d.onclose = () => d.remove();
    d.showModal();
  }
  function manage() {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "h3", "People & invitations");
    for (const member of users) {
      const row = el(d, "div");
      el(row, "span", member.name + " · " + member.role);
      if (member.role !== "gm")
        button(row, "Revoke", () => {
          if (
            confirm("Disconnect " + member.name + " and invalidate their link?")
          ) {
            send({ op: "revoke", user: member.id });
            d.close();
          }
        });
    }
    const name = field(d, "Name"),
      role = select(d, "Role", [
        ["player", "Player"],
        ["spectator", "Spectator"],
      ]),
      pass = field(d, "Optional password", "password");
    button(d, "Create invite", () => {
      if (name.value.trim()) {
        send({
          op: "invite",
          name: name.value,
          role: role.value,
          password: pass.value,
        });
        d.close();
      }
    });
    button(d, "Done", () => d.close());
    d.onclose = () => d.remove();
    d.showModal();
  }
  function permissions(p: Shared) {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "h3", "Share · " + p.title);
    el(
      d,
      "p",
      "Inherits from parent pages. Sharing a scene shows all its tokens. Owners edit and move linked tokens. Editors only edit. Controllers only move.",
    );
    for (const member of [
      { id: "*", name: "Everyone", role: "" },
      ...users.filter((u) => u.role !== "gm"),
    ]) {
      const row = el(d, "div");
      el(row, "span", member.name);
      const s = select(
        row,
        member.name + " access",
        (member.role === "spectator"
          ? ["inherit", "none", "view"]
          : ["inherit", "none", "view", "control", "edit", "owner"]
        ).map((k) => [k]),
      );
      s.value =
        state.acl.find((a) => a.page === p.id && a.user === member.id)?.right ??
        "inherit";
      s.onchange = () =>
        send({ op: "share", page: p.id, user: member.id, right: s.value });
    }
    button(d, "Done", () => d.close());
    d.onclose = () => d.remove();
    d.showModal();
  }
  connect();
}
