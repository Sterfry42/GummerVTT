import messageSound from "./sounds/kenney-drop-002.ogg";
import { builder } from "./fiveUI";
import { actionButton } from "./commands";
import { openPageSheet } from "./entityUI";
import { confirmAction } from "./popup";
import { face } from "./identity";
import { isType } from "./packages/policy";
import { appearance, themes } from "./home";
import { install, type Schema } from "./catalog";
import { notify, syncBoard } from "./tabletop";

import { packages, types } from "./packages/registry";
import { type BoardData } from "./model";
import { Workspace, assets } from "./storage";
import type { Page, Doc } from "./packages/registry";

import "./hosted.css";

import {
  receiveProfile,
  prefs,
  animateRoll,
  animateAction,
  type Player,
} from "./players";
type Scene = BoardData & { versionCounter?: number };
type Member = { name: string; id: string; role: string };
type Shared = Page & { right: string };
import { buildVampire } from "./vtmUI";
import { vampire, v5 } from "./packages/vtm";
import { syncChat, type Entry } from "./chat";
type State = {
  events: import("./events").Combat[];
  presence: Player[];
  feed: Entry[];
  contacts: { id: string; name: string }[];
  available?: { id: string; title: string }[];
  active?: string;
  present?: string;
  pending: { id: string; role: string }[];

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
  return actionButton(h, { label, run: fn });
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
type Account = { id: string; name: string; admin: number };
type Campaign = {
  character?: string;
  id: string;
  title: string;
  role?: string;
};
type Lobby = {
  info?: { role: string; title: string };
  me?: Account;
  campaigns: Campaign[];
  users: Account[];
  members: (Member & { account: string; world: string })[];
};
async function request(data: object, path = "/api/account") {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Request failed");
  return result;
}
export async function lobby() {
  const root = el(document.body, "div", "", "live lobby");
  const card = el(root, "div", "", "accountCard");
  const error = el(root, "p", "", "accountError");
  const token = location.hash.startsWith("#invite=")
    ? location.hash.slice(8)
    : "";
  function enter(world: string) {
    location.assign("/?campaign=" + encodeURIComponent(world));
  }
  function action(h: HTMLElement, label: string, run: () => Promise<void>) {
    const b = button(h, label, async () => {
      b.disabled = true;
      error.textContent = "";
      try {
        await run();
      } catch (e) {
        error.textContent = String(e);
      } finally {
        b.disabled = false;
      }
    });
    return b;
  }
  async function draw() {
    const { info, me, campaigns, users, members }: Lobby = await request({
      op: "lobby",
      token,
    });
    card.replaceChildren();
    const mark = el(card, "div", "", "lobbyMark");
    mark.append(document.querySelector("#brand svg")!.cloneNode(true));
    el(mark, "strong", "Gummer");
    const appearance = select(mark, "Appearance", themes);
    appearance.value = document.body.dataset.theme ?? "studio";
    appearance.onchange = () => {
      document.body.dataset.theme = appearance.value;
      document.body.classList.toggle("light", appearance.value === "light");
      localStorage.setItem("gummer.theme", appearance.value);
    };
    el(
      card,
      "h1",
      info ? "Join " + info.title : me ? "My campaigns" : "Welcome to Gummer",
    );
    if (token && !info)
      el(card, "p", "This invitation has already been used or revoked.");
    if (info) el(card, "p", "You’re invited as " + info.role + ".");
    async function accept() {
      enter((await request({ op: "accept", token })).world);
    }
    if (!me) {
      const form = el(card, "form");
      const name = field(form, "Username"),
        password = field(form, "Password (8+ characters)", "password");
      name.autocomplete = "username";
      password.autocomplete = "current-password";
      const row = el(form, "div");
      const login = (op: string) => async () => {
        await request({
          op,
          name: name.value.trim(),
          password: password.value,
        });
        if (info) await accept();
        else await draw();
      };
      const sign = action(
        row,
        info ? "Sign in & join" : "Sign in",
        login("login"),
      );
      action(
        row,
        info ? "Create account & join" : "Create account",
        login("register"),
      );
      form.onsubmit = (e) => {
        e.preventDefault();
        sign.click();
      };
      password.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          sign.click();
        }
      };
      return;
    }
    const top = el(card, "div");
    el(top, "span", me.name + (me.admin ? " · Server admin" : ""));
    action(top, "Sign out", async () => {
      await request({ op: "logout" });
      location.reload();
    });
    if (info) action(card, "Accept as " + me.name, accept);
    if (!campaigns.some((c) => c.role))
      el(
        card,
        "p",
        "No memberships yet. Open a GM invitation or refresh after being added.",
      );
    action(top, "Refresh", draw);
    const shelf = el(card, "div", "", "campaignShelf");
    for (const c of campaigns)
      if (c.role) {
        const b = button(shelf, "", () => enter(c.id));
        b.className = "campaignEntry";
        el(b, "small", c.role.toUpperCase());
        el(b, "strong", c.title);
        el(
          b,
          "span",
          c.character ? "Play as " + c.character + " →" : "Open campaign →",
        );
      }
    const join = el(card, "details");
    el(join, "summary", "Join a campaign");
    const row = el(join, "div");
    const link = field(row, "Invitation link");
    action(row, "Join", async () => {
      const key = link.value.split("#invite=")[1]?.trim();
      if (!key) throw Error("Paste the invitation link from your GM.");
      location.hash = "invite=" + key;
      location.reload();
    });
    if (!me.admin) return;
    const admin = el(card, "details", "", "administration");
    el(admin, "summary", "Server administration");
    const settings = el(admin, "div", "", "adminBody");
    const create = el(settings, "div"),
      title = field(create, "Campaign name");
    async function host(snapshot: object) {
      enter((await request(snapshot, "/api/host")).world);
    }
    action(create, "Create campaign", async () => {
      if (!title.value.trim()) throw Error("Enter a campaign name");
      const w = new Workspace(),
        root = w.createCampaign(title.value.trim());
      const scene = w.create("table.scene", "Starting scene", root.id);
      await host({
        ...w.campaignSnapshot(root.id),
        disabled: [v5],
        present: scene.boardId,
      });
    });
    const upload = el(settings, "div"),
      file = field(upload, "Campaign export", "file");
    file.accept = ".json";
    action(upload, "Import campaign", async () => {
      if (file.files?.length)
        await host(JSON.parse(await file.files[0].text()));
    });
    async function change(data: object) {
      await request(data);
      await draw();
    }
    for (const c of campaigns) {
      const d = el(settings, "details");
      el(d, "summary", c.title);
      const world = c.id;
      const edit = el(d, "div"),
        name = field(edit, "Title");
      name.value = c.title;
      action(edit, "Rename", () =>
        change({ op: "rename", world, title: name.value }),
      );
      action(edit, "Delete campaign", async () => {
        if (await confirmAction("Permanently delete " + c.title + "?"))
          await change({ op: "delete", world });
      });
      function membership(m?: Member & { account: string }) {
        const row = el(d, "div");
        if (m) el(row, "span", m.name + (m.account ? "" : " · legacy"));
        const a = select(
          row,
          "Account",
          users.map((u) => [u.id, u.name]),
        );
        if (m?.account) {
          a.value = m.account;
          a.disabled = true;
        }
        const r = select(row, "Campaign role", [
          ["player", "Player"],
          ["gm", "GM"],
          ["spectator", "Spectator"],
        ]);
        if (m) r.value = m.role;
        const save = (role: string) =>
          change({
            op: "membership",
            world,
            account: a.value,
            member: m?.id,
            role,
          });
        action(row, m ? "Save" : "Add member", () => save(r.value));
        if (m)
          action(row, "Remove", async () => {
            if (await confirmAction("Remove " + m.name + " from campaign?"))
              await save("remove");
          });
      }
      for (const m of members.filter((m) => m.world === world)) membership(m);
      membership();
    }
    const accounts = el(settings, "details");
    el(accounts, "summary", "Server accounts");
    for (const u of users) {
      const row = el(accounts, "div");
      el(row, "span", u.name);
      const password = field(row, "New password", "password");
      action(row, "Reset password", () =>
        change({ op: "reset", account: u.id, password: password.value }),
      );
      if (!u.admin)
        action(row, "Delete user", async () => {
          if (
            await confirmAction(
              "Delete " + u.name + " and remove all memberships?",
            )
          )
            await change({ op: "deleteUser", account: u.id });
        });
    }
  }
  try {
    await draw();
  } catch (e) {
    error.textContent = "Server unavailable. " + String(e);
    button(card, "Retry", () => location.reload());
  }
}
export function joinHosted(
  w: Workspace,
  openPage: (p: Page, view?: "board" | "document") => void,
  refresh: (full: boolean) => void,
) {
  const preview = new URLSearchParams(location.search).get("preview");
  w.preview = !!preview;
  const world = new URLSearchParams(location.search).get("campaign");
  const root = el(document.body, "div", "", "live");
  const header = el(root, "div", "", "liveHeader");
  const title = el(header, "b", "Connecting to Gummer…");
  const login = el(header, "div"),
    join = button(login, "Reconnect", connect);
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
    failed = false;
  const bases = new Map<string, number | null>();
  const dirtyPages = new Set<string>(),
    dirtyBoards = new Set<string>(),
    sending = new Set<string>();
  let known = new Set<string>();
  const hasWork = () =>
    !!(dirtySchema || dirtyPages.size || dirtyBoards.size || flight);
  function send(data: Record<string, unknown>) {
    if (preview) return 0;
    if (socket.readyState !== 1 || !me) {
      notify("Reconnect to save");
      return 0;
    }
    // Serialize sheet/board changes ahead of any operation that reads them.
    if (
      (data.v5 ||
        ["action", "applyEffect", "event", "moveGroup"].includes(
          String(data.op),
        )) &&
      hasWork()
    ) {
      flush();
      if (failed || dirtyBoards.size || dirtyPages.size || dirtySchema) {
        notify("Finish saving changes before acting.");
        return 0;
      }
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
  function claims(list: HTMLElement) {
    list.replaceChildren();
    for (const p of state.available ?? [])
      button(list, "Take control · " + p.title, () => {
        send({ op: "claim", page: p.id });
        list.closest("dialog")?.close();
      });
  }
  function choose() {
    const d = el(root, "dialog", "", "liveDialog");
    d.id = "choosePC";
    el(d, "h3", "Choose your character");
    el(d, "p", state.title + " · " + me.name);
    for (const p of state.pages.filter(
      (p) => p.right === "owner" && isType(p.typeId, "core.pc"),
    ))
      button(d, "Play as " + p.title, () => {
        send({ op: "activate", page: p.id });
        d.close();
      }).prepend(face(w, { page: p }));
    claims(el(d, "div", "", "claimable"));
    const name = field(d, "Character name");
    const type = select(
      d,
      "Character type",
      [...types]
        .filter(
          ([id, t]) =>
            isType(id, "core.pc") &&
            !state.disabled.includes(t.packageId ?? "") &&
            ![...types.values()].some(
              (x) =>
                x.replaces === id &&
                !state.disabled.includes(x.packageId ?? ""),
            ),
        )
        .map(([id, t]) => [id, t.label]),
    );
    function submitCharacter(temp: Workspace) {
      const refs = new Set(
        JSON.stringify([...temp.docs.values()]).match(
          /asset:[a-f0-9-]{36}/gi,
        ) ?? [],
      );
      send({
        op: "patch",
        onboarding: true,
        assets: [...assets].filter(([key]) => refs.has(key) && !known.has(key)),
        pages: temp.list.map((p) => ({
          key: p.id,
          page: p,
          doc: temp.docs.get(p.id),
          base: null,
        })),
      });
      d.close();
    }
    const guided = button(d, "Build 5e character", () => {
      const temp = new Workspace();
      void builder(temp, () => submitCharacter(temp), undefined, {
        name: name.value.trim(),
        key: [world, me.id, "join"].join("."),
      });
    });
    const kindred = button(d, "Build V5 vampire", () => {
      const temp = new Workspace();
      buildVampire(
        temp,
        () => submitCharacter(temp),
        name.value.trim(),
        [world, me.id, "join"].join("."),
      );
    });
    type.onchange = () => {
      guided.hidden = type.value !== "five.pc";
      kindred.hidden = type.value !== vampire;
    };
    type.dispatchEvent(new Event("change"));
    button(d, "Create character", () => {
      if (!name.value.trim()) return name.focus();
      const temp = new Workspace();
      temp.create(type.value, name.value.trim(), null);
      submitCharacter(temp);
    });
    button(d, "Campaigns", () => location.assign("/"));
    if (state.active) button(d, "Cancel", () => d.close());
    d.onclose = () => d.remove();
    d.oncancel = (e) => {
      if (!state.active) e.preventDefault();
    };
    d.showModal();
  }
  function panel() {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "h3", state.title);
    el(d, "p", me.name + " · " + me.role + " · Online: " + online.join(", "));
    if (w.referee) {
      for (const user of users.filter((u) => u.role === "player"))
        button(d, "Preview as " + user.name, () => {
          const url = new URL(location.href);
          url.searchParams.set("preview", user.id);
          window.open(url, "_blank", "noopener");
        });
      button(d, "People & invites", () => {
        d.close();
        manage();
      });
      if (w.active?.boardId) {
        el(d, "h4", "Present this scene · spawn coordinates");
        const row = el(d, "div"),
          x = field(row, "X", "number"),
          y = field(row, "Y", "number");
        button(d, "Present to players", () => {
          send({
            op: "present",
            board: w.active.boardId,
            x: Number(x.value),
            y: Number(y.value),
          });
          d.close();
        });
      }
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
        const label = el(d, "label", pkg.name ?? pkg.id);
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
    if (!preview && me.role === "player") {
      button(d, "Choose character", () => {
        d.close();
        choose();
      });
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
    sessionKey = (preview ? "gummer.preview." : "gummer.layout.") + me.id;
    try {
      Object.assign(
        w.layout,
        JSON.parse(localStorage.getItem(sessionKey) ?? "{}"),
      );
    } catch {}
    w.layout.theme = localStorage.getItem("gummer.theme") ?? w.layout.theme;
    appearance(w);
    if (preview) {
      const exit = button(document.body, "Preview · " + me.name + "  ×", () =>
        location.replace("/?campaign=" + world),
      );
      exit.className = "exitPreview";
    }
    w.remote = {
      gm: me.role === "gm",
      get busy() {
        return hasWork();
      },
      ink: (board, edit) => send({ op: "ink", board, edit }),
      event: (board, command) => send({ op: "event", board, command }),
      control,
      choose,
      previewMove(board, token, point) {
        if (
          !preview &&
          socket.readyState === 1 &&
          socket.bufferedAmount < 65536
        )
          socket.send(
            JSON.stringify({
              op: "previewMove",
              board,
              token,
              x: point?.x,
              y: point?.y,
              cancel: !token,
            }),
          );
      },
      moveGroup: (board, from, dx, dy) =>
        send({ op: "moveGroup", board, from, dx, dy }),
      move(board, token, x, y, flipped) {
        send({ op: "move", board, token, x, y, flipped });
      },
      save(batch) {
        if (preview) return;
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

    share.hidden = !w.referee;
    document.body.dataset.role = me.role;
  }
  function receive(next: State, ack?: number) {
    const eventsChanged =
      JSON.stringify(w.events) !== JSON.stringify(next.events);
    w.events = next.events ?? [];
    w.activePC = next.active;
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
    const activeOwner = w.owner(w.layout.active);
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
    const changedReferences = new Set<string>();
    for (const p of next.pages) {
      const old = previous.get(p.id);
      if (old?.revision !== p.revision) changedReferences.add(p.id);
      if (old && (old.right !== p.right || old.boardOnly !== p.boardOnly)) {
        full = true;
        closeDialogs();
      }
      if (dirtyPages.has(p.id) || sending.has(p.id)) continue;
      const remote =
        !own &&
        (!old ||
          old.revision !== p.revision ||
          old.parentId !== p.parentId ||
          old.boardOnly !== p.boardOnly);
      if (remote) pagesChanged = true;
      if (
        remote &&
        (p.id === w.layout.active || p.id === activeOwner?.root.id)
      ) {
        full = true;
        if (started) closeDialogs();
      }
      if (
        remote &&
        started &&
        document.querySelector(".folio")?.getAttribute("data-page") === p.id
      )
        closeDialogs();
      // Keep editor references alive across acknowledgements, but replace changed projections.
      const previousPage = w.pages.get(p.id);
      if (
        previousPage &&
        !failed &&
        !remote &&
        old &&
        old.right === p.right &&
        p.database?.entries?.some((e) => e.instance)
      ) {
        if (
          JSON.stringify(previousPage.database) === JSON.stringify(p.database)
        ) {
          Object.assign(previousPage, {
            ...p,
            database: previousPage.database,
          });
          continue;
        }
        if (activeOwner?.root.id === p.id) full = true;
      }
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
      if (!changed) {
        if (pagesChanged && !full) syncBoard(id);
        continue;
      }
      const local = w.boards.get(id);
      if (
        own &&
        local &&
        JSON.stringify(local.tokens) === JSON.stringify(b.tokens)
      ) {
        const inkChanged = JSON.stringify(local.ink) !== JSON.stringify(b.ink);
        Object.assign(local, { ...b, tokens: local.tokens });
        if (inkChanged) syncBoard(id);
        continue;
      }
      const copy = structuredClone(b);

      w.boards.set(id, copy);
      if (
        !own &&
        changed &&
        (activeOwner?.board?.id === id ||
          (!w.layout.tabletop && w.active?.boardId === id))
      )
        full = true;
      if (!full && (changed || pagesChanged)) syncBoard(id);
    }
    if (eventsChanged) window.dispatchEvent(new Event("combat-update"));
    else if (!full && !w.layout.tabletop)
      window.dispatchEvent(new Event("workspace-board-data"));
    const prevRoll = state?.feed?.at(-1);
    const prior = new Map(
      state?.feed?.map((e) => [e.id, e.card?.lines.length ?? 0]),
    );
    const changedPC = next.active && state?.active !== next.active;
    const scene = next.pages.find(
      (p) => p.boardId && p.boardId === next.present,
    );
    const follow = scene && state?.present !== next.present && me.role !== "gm";
    const changedChoices =
      JSON.stringify(state?.available) !== JSON.stringify(next.available);
    const allowed = new Set(
      next.pages.filter((p) => !p.boardOnly).map((p) => p.id),
    );
    // Local drafts can outlive a grant while a save is in flight.
    if (
      w.referencePages &&
      [...w.referencePages].some((id) => !allowed.has(id))
    ) {
      full = true;
      closeDialogs();
    }
    w.referencePages = allowed;
    state = next;
    syncChat({
      feed: next.feed ?? [],
      contacts: next.contacts ?? [],
      me,
      send,
    });
    if (changedChoices || full) {
      const picker = root.querySelector<HTMLDialogElement>("#choosePC[open]");
      if (picker) {
        const list = picker.querySelector<HTMLElement>(".claimable");
        if (list) claims(list);
      }
    }
    if (next.active && changedPC)
      root.querySelector<HTMLDialogElement>("#choosePC[open]")?.close();
    if (!preview && me.role === "player" && !next.active) {
      w.refreshCards?.();
      document.getElementById("workspace")!.hidden = true;
      header.hidden = true;
      if (!root.querySelector("#choosePC[open]")) choose();
      started = false;
      return;
    }
    if (changedPC || follow) {
      const target = scene ?? w.pages.get(next.active!);
      if (target) {
        w.layout.active = target.id;
        w.layout.tabletop = !!target.boardId;
        full = true;
      }
    }
    if (!w.pages.size) {
      w.refreshCards?.();
      document.getElementById("workspace")!.hidden = true;
      header.hidden = false;
      title.textContent = "Waiting for a shared page";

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
    if (w.active.boardOnly) w.layout.tabletop = true;
    if (!w.tabletopEnabled || !w.active.boardId) w.layout.tabletop = false;
    w.layout.tabs = w.layout.tabs.filter((id) => w.pages.has(id));
    if (!w.owner(w.active.id) && !w.layout.tabs.includes(w.active.id))
      w.layout.tabs.push(w.active.id);
    session.textContent = me.name + " · " + me.role + " · " + online.length;

    document.querySelectorAll("#bar .shortcut").forEach((n) => n.remove());
    if (me.role === "player") {
      const pc = w.pages.get(next.active!);
      if (pc) {
        const own = face(w, {
          page: pc,
          title: "Open sheet · " + pc.title,
          action: () => {
            openPageSheet(w, pc, openPage, () => refresh(true));
          },
        });
        own.classList.add("shortcut", "ownCharacter");
        document.getElementById("bar")!.append(own);
      }
      if (scene)
        button(document.getElementById("bar")!, "Table", () =>
          openPage(w.pages.get(scene.id)!, "board"),
        ).className = "shortcut";
    }
    document.title = state.title + " · Gummer";
    document.getElementById("workspace")!.hidden = false;
    if (pagesChanged && w.active.database) full = true;
    if (full || own || pagesChanged) refresh(full);
    if (!full && changedReferences.size) {
      w.refreshCards?.(changedReferences);
      window.dispatchEvent(new Event("structured-update"));
    }
    if (changedPC && !preview && types.get(w.active.typeId)?.sheet?.open)
      document
        .querySelector<HTMLButtonElement>(
          ".folioOpen:not(.placeAction,.playAction)",
        )
        ?.click();
    if (pagesChanged && !full)
      window.dispatchEvent(new Event("property-update"));
    const entry = next.feed?.at(-1);
    if (started) {
      if (
        !preview &&
        localStorage.getItem("gummer.muteChat") !== "true" &&
        next.feed?.some(
          (e) =>
            e.kind === "chat" &&
            e.sender !== me.id &&
            !prior.has(e.id) &&
            (!prevRoll || e.at >= prevRoll.at),
        )
      ) {
        const ping = new Audio(messageSound);
        ping.volume = 0.22;
        void ping.play().catch(() => {});
      }
      for (const e of next.feed ?? [])
        if (e.card && (prior.has(e.id) || !prevRoll || e.at >= prevRoll.at)) {
          const from = prior.get(e.id) ?? 0;
          if (e.card.lines.length > from)
            animateAction(
              { ...e.card, lines: e.card.lines.slice(from) },
              e.sender === me.id,
              e.dice,
            );
        }
      const fresh = (next.feed ?? []).filter(
        (e) => e.roll && !prior.has(e.id) && (!prevRoll || e.at >= prevRoll.at),
      );
      const initiative = fresh.filter(
        (e) => e.token && e.caption === "Initiative",
      );
      if (initiative.length)
        animateRoll(
          initiative.flatMap((e) => e.roll!.values),
          "d20",
          initiative[0].sender === me.id,
          initiative[0].dice,
        );
      for (const e of fresh)
        if (!initiative.includes(e))
          animateRoll(
            e.roll!.values,
            e.roll!.label,
            e.sender === me.id,
            e.dice,
            e.hungerDice,
          );
      for (const e of fresh)
        if (e.hungerDice !== undefined && e.sender === me.id)
          window.dispatchEvent(new CustomEvent("v5-result", { detail: e }));
    }
    if (started && entry?.roll && entry.id !== prevRoll?.id) {
      window.dispatchEvent(
        new CustomEvent("workspace-roll", { detail: entry.roll }),
      );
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
      socket.send(JSON.stringify({ op: "join", world, preview }));
    socket.onclose = (e) => {
      join.disabled = false;
      login.hidden = false;
      header.hidden = false;
      w.status("Disconnected");
      title.textContent = "Disconnected";
      w.referencePages = new Set();
      w.refreshCards?.();
      closeDialogs();
      document.getElementById("workspace")!.hidden = true;
      if (e.code === 4003) {
        feedback.textContent ||= "Session ended. Return home to sign in.";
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
      if (packet.ghost) {
        window.dispatchEvent(
          new CustomEvent("movement-preview", { detail: packet.ghost }),
        );
        return;
      }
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
        showLinks(packet.invite);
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
            if (typeof m.flipped === "boolean") t.flipped = m.flipped;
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
      if (me && (me.id !== packet.me.id || me.role !== packet.me.role)) {
        location.reload();
        return;
      }
      me = packet.me;
      users = packet.users;
      online = packet.online;
      if (!w.remote) setup();
      receiveProfile(packet.profile, packet.state.presence, (p) =>
        send({ op: "profile", profile: p }),
      );
      if (prefs.theme) {
        w.layout.theme = prefs.theme;
        appearance(w);
      }
      for (const id of known) if (!packet.keep.includes(id)) assets.delete(id);
      known = new Set(packet.keep);
      for (const [id, value] of packet.assets) assets.set(id, value);
      receive(packet.state, packet.ack);
    };
  }
  function showLinks(tokens: string[]) {
    const d = el(root, "dialog", "", "liveDialog");
    el(d, "p", "Send one private invitation per person. Each works once.");
    for (const token of tokens) {
      const value = location.origin + "/#invite=" + token;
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
    }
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
        button(row, "Revoke", async () => {
          if (
            await confirmAction(
              "Disconnect " + member.name + " and remove membership?",
            )
          ) {
            send({ op: "revoke", user: member.id });
            d.close();
          }
        });
    }
    const role = select(d, "Role", [
        ["player", "Player"],
        ["spectator", "Spectator"],
        ["gm", "GM"],
      ]),
      count = field(d, "Number of invites", "number");
    count.min = "1";
    count.max = "12";
    count.value = "1";
    button(d, "Create invites", () => {
      if (!count.reportValidity()) return;
      send({ op: "invite", role: role.value, count: Number(count.value) });
      d.close();
    });
    for (const i of state.pending)
      button(d, "Revoke unused " + i.role + " · " + i.id.slice(0, 6), () => {
        send({ op: "cancel", id: i.id });
        d.close();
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
      "Inherits from parent pages. Sharing includes scene notes. Hidden tokens and GM sections stay private. Owners edit and move linked tokens. Editors only edit. Controllers only move.",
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
