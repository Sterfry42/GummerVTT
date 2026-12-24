import Phaser from "phaser";
import { Table } from "./view";
import { Board, type BoardData, type Token } from "./model";
import { Workspace, assets } from "./storage";
import type { Page, Doc } from "./packages/registry";
import { words, artwork } from "./sections";
import { characterSheet } from "./character";
import "./hosted.css";

type Member = { name: string; id: string; role: string };
type Shared = Page & { right: string };
type State = {
  pages: Shared[];
  documents: [string, Doc][];
  boards: [string, BoardData][];
  title: string;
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

export function joinHosted() {
  const token = location.hash.slice(6);
  const root = el(document.body, "div", "", "live");
  const header = el(root, "div", "", "liveHeader");
  const title = el(header, "b", "Gummer"),
    status = el(header, "span", "Connecting…");
  const login = el(header, "div"),
    password = field(login, "Password if set", "password");
  const join = button(login, "Connect", connect);
  password.onkeydown = (e) => {
    if (e.key === "Enter") connect();
  };
  button(header, "Leave", () => location.replace("/"));
  const side = el(root, "div", "", "liveSide"),
    center = el(root, "div", "", "liveCenter");
  const foot = el(root, "div", "", "liveFoot");
  const feedback = el(foot, "span");
  let sheetRoll = 0;
  let socket: WebSocket,
    state: State,
    me: Member,
    users: Member[] = [],
    online: string[] = [],
    active = "",
    last = "",
    seq = 0,
    stopped = false;
  let dispose = () => {},
    board: Board | undefined,
    table: Table | undefined;
  const pending = new Map<number, string>();
  const w = new Workspace({
    save(page, doc) {
      const base = page.revision;
      if (send({ op: "edit", page: page.id, base, doc, title: page.title }))
        page.revision++;
    },
  });
  function send(action: Record<string, unknown>) {
    if (socket.readyState !== 1 || !me) {
      feedback.textContent = "Disconnected · reopen before editing";
      return false;
    }
    feedback.textContent = "";
    const n = ++seq;
    if (action.op === "edit") pending.set(n, String(action.page));
    socket.send(JSON.stringify({ ...action, seq: n }));
    return true;
  }
  function closeDialogs() {
    document
      .querySelectorAll<HTMLDialogElement>("dialog[open]")
      .forEach((d) => d.close());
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
      status.textContent = "Disconnected";
      closeDialogs();
      if (pending.size)
        feedback.textContent =
          "Save interrupted. Check your changes after reconnecting.";
      pending.clear();
      side.replaceChildren();
      dispose();
      center.replaceChildren();
      last = "";
      if (e.code === 4003) {
        stopped = true;
        feedback.textContent ||= "Access revoked or invalid invite";
      } else if (!stopped) setTimeout(connect, 2500);
    };
    socket.onmessage = (e) => {
      const packet = JSON.parse(e.data);
      if (packet.error) {
        feedback.textContent = packet.error;
        pending.clear();
        closeDialogs();
        last = "";
        return;
      }
      if (packet.invite) {
        showLink(
          link(packet.invite),
          "Send this private link to the invited person.",
        );
        return;
      }
      if (!login.hidden) feedback.textContent = "";
      stopped = false;
      login.hidden = true;
      pending.delete(packet.ack);
      if (packet.move) {
        const move = packet.move;
        const x = state.boards
          .find(([id]) => id === move.board)?.[1]
          .tokens.find((t) => t.id === move.token);
        if (x) {
          x.x = move.x;
          x.y = move.y;
          if (board && board.data.id === move.board && table) {
            const placed = board.find(move.token);
            if (placed) {
              if (table.selected === move.token && !packet.ack) table.cancel();
              placed.x = x.x;
              placed.y = x.y;
              table.invalidate();
            }
          }
        }
        return;
      }
      state = packet.state;
      const result = document.querySelector(".folio .f-result");
      if (
        result &&
        packet.ack &&
        state.rolls.length &&
        packet.ack === sheetRoll
      ) {
        const r = state.rolls[0];
        result.textContent =
          r.label + " · [" + r.values.join(", ") + "] → " + r.total;
      }
      me = packet.me;
      users = packet.users;
      online = packet.online;
      for (const id of assets.keys())
        if (!packet.keep.includes(id)) assets.delete(id);
      for (const [id, value] of packet.assets) assets.set(id, value);
      const docs = new Map(state.documents);
      const keep = new Set(state.pages.map((p) => p.id));
      for (const id of w.pages.keys())
        if (!keep.has(id)) {
          w.pages.delete(id);
          w.docs.delete(id);
          closeDialogs();
        }
      for (const page of state.pages) {
        const old = w.pages.get(page.id) as Shared | undefined;
        if (old && old.right !== page.right) {
          closeDialogs();
          last = "";
        }
        if (
          old &&
          [...pending.values()].includes(page.id) &&
          old.right === page.right
        )
          continue;
        if (
          old &&
          old.revision !== page.revision &&
          page.id === active &&
          !packet.ack
        )
          closeDialogs();
        w.pages.set(page.id, old ? Object.assign(old, page) : page);
        w.docs.set(page.id, docs.get(page.id)!);
      }
      w.layout.disabled = { "": state.disabled };
      title.textContent = state.title;
      status.textContent =
        me.name + " · " + me.role + " · " + online.length + " online";
      if (!keep.has(active))
        active =
          state.pages.find((p) => p.boardId)?.id ?? state.pages[0]?.id ?? "";
      draw();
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
  function draw() {
    side.replaceChildren();
    const gm = me.role === "gm";
    if (gm) {
      button(side, "People & invites", manage);
      button(side, "Save GM link", () =>
        showLink(
          link(token),
          "Bookmark this private GM link to return. Never give it to players.",
        ),
      );
    }
    if (me.role !== "spectator") {
      const create = (scene: boolean) => {
        const title = prompt(
          scene
            ? "Scene name"
            : gm
              ? "Private note title"
              : "Note title · visible to you and the GM",
        )?.trim();
        if (title) send({ op: "create", scene, title });
      };
      button(side, gm ? "New private note" : "New note · you + GM", () =>
        create(false),
      );
      if (gm) button(side, "New scene", () => create(true));
    }
    el(side, "h4", "Campaign");
    for (const p of state.pages) {
      const b = button(side, (p.boardId ? "◈  " : "") + p.title, () => {
        active = p.id;
        draw();
      });
      b.setAttribute("aria-pressed", String(active === p.id));
    }
    el(side, "h4", "Shared rolls");
    if (me.role !== "spectator") {
      const bar = el(side, "div"),
        expr = field(bar, "d20");
      const submit = () => send({ op: "roll", expr: expr.value || "d20" });
      expr.onkeydown = (e) => {
        if (e.key === "Enter") submit();
      };
      button(bar, "Roll", submit);
    }
    for (const r of state.rolls.slice(0, 8))
      el(side, "p", r.who + " · " + r.label + " → " + r.total);
    const p = w.pages.get(active) as Shared | undefined;
    if (!p) {
      dispose();
      center.replaceChildren();
      el(center, "p", "Waiting for the GM to share a scene or page.");
      last = "";
      return;
    }
    const scene = state.boards.find(([id]) => id === p.boardId)?.[1];
    const stamp =
      p.id +
      ":" +
      p.right +
      ":" +
      (scene
        ? JSON.stringify([users, state.controls, state.pages.map((q) => q.id)])
        : p.revision);
    if (stamp === last) {
      if (
        scene &&
        board &&
        table &&
        JSON.stringify(board.data) !== JSON.stringify(scene)
      ) {
        table.cancel();
        board.data = structuredClone(scene);
        table.invalidate();
        table.onSelect();
      }
      return;
    }
    last = stamp;
    dispose();
    dispose = () => {};
    center.replaceChildren();
    const top = el(center, "div", "", "liveTools");
    el(top, "strong", p.title);
    if (gm) button(top, "Share", () => permissions(p));
    if (scene) {
      mount(scene, gm, top);
      return;
    }
    const writable = ["owner", "edit"].includes(p.right);
    const doc = w.docs.get(p.id)!;
    const content = el(center, "div", "", "liveDoc");
    if (writable && p.typeId === "five.pc" && w.enabled("five.revised"))
      button(top, "Character sheet", () =>
        characterSheet(
          w,
          p,
          () => {
            last = "";
            if (socket.readyState === 1) draw();
          },
          (expr, mode) => {
            if (send({ op: "roll", expr, mode })) sheetRoll = seq;
          },
        ),
      );
    const draft = structuredClone(doc);
    let editing = false;
    if (writable)
      button(top, "Edit text", () => {
        if (editing) return;
        editing = true;
        content.replaceChildren();
        function visit(n: Doc) {
          if (
            n.type === "text" ||
            (n.type === "paragraph" && !n.content?.length)
          ) {
            const f = el(content, "textarea");
            f.value = n.text ?? "";
            f.oninput = () => {
              if (n.type === "text") n.text = f.value;
              else n.content = f.value ? [{ type: "text", text: f.value }] : [];
            };
          } else n.content?.forEach(visit);
        }
        visit(draft);
        button(content, "Save changes", () =>
          send({ op: "edit", page: p.id, base: p.revision, doc: draft }),
        );
        button(content, "Cancel", () => {
          last = "";
          draw();
        });
      });
    for (const n of doc.content ?? []) {
      if (n.type === "table") {
        for (const row of n.content ?? [])
          el(content, "p", row.content?.map(words).join("   ·   ") ?? "");
      } else if (n.type === "image" && assets.has(n.attrs?.src))
        el(content, "img").src = assets.get(n.attrs?.src)!;
      else el(content, n.type === "heading" ? "h3" : "p", words(n));
    }
  }
  function mount(scene: BoardData, gm: boolean, top: HTMLElement) {
    const area = el(center, "div", "", "liveBoard"),
      tools = el(center, "div", "", "liveTools");
    const t = (table = new Table()),
      b = (board = new Board(structuredClone(scene)));
    t.board = b;
    t.resolveArt = (x) => {
      const page = w.pages.get(x.target?.objectId ?? "");
      return page ? artwork(w, page) || x.art : x.art;
    };
    t.canMove = (x) => !!(x as Token & { movable: boolean }).movable;
    t.onChange = () => {
      const x = b.find(t.selected);
      if (x && t.canMove(x))
        send({ op: "move", board: scene.id, token: x.id, x: x.x, y: x.y });
    };
    function selection() {
      tools.replaceChildren();
      const x = b.find(t.selected);
      if (!x) {
        el(
          tools,
          "span",
          "Drag your tokens · Pan on empty space · Scroll to zoom",
        );
        return;
      }
      el(
        tools,
        "span",
        x.name + (t.canMove(x) ? " · Controlled" : " · View only"),
      );
      const id = x.target?.objectId;
      if (id && w.pages.has(id))
        button(tools, "Open page", () => {
          active = id;
          draw();
        });
      if (gm) {
        const owner = select(tools, "Token control", [
          ["inherit", "Use page control"],
          ["gm", "GM only"],
          ["*", "All players"],
          ...users
            .filter((u) => u.role === "player")
            .map((u) => [u.id, u.name]),
        ]);
        owner.value =
          state.controls.find((c) => c.board === scene.id && c.token === x.id)
            ?.user ?? "inherit";
        owner.onchange = () =>
          send({
            op: "assign",
            board: scene.id,
            token: x.id,
            user: owner.value,
          });
        button(tools, "Remove token", () =>
          send({ op: "remove", board: scene.id, token: x.id }),
        );
      }
    }
    if (gm) {
      const q = select(top, "Place page", [
        ["", "Choose token…"],
        ...state.pages.filter((p) => !p.boardId).map((p) => [p.id, p.title]),
      ]);
      button(top, "Place", () => {
        if (q.value) send({ op: "place", board: scene.id, page: q.value });
      });
    }
    t.onSelect = selection;
    selection();
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: area,
      scene: t,
      scale: { mode: Phaser.Scale.RESIZE },
      audio: { noAudio: true },
      input: { mouse: false, touch: false, keyboard: false },
      banner: false,
    });
    const observer = new ResizeObserver(() => {
      if (game.isBooted && area.clientWidth)
        game.scale.resize(area.clientWidth, area.clientHeight);
    });
    observer.observe(area);
    dispose = () => {
      observer.disconnect();
      game.destroy(true);
    };
  }
  connect();
}
