import { testV5, type Test } from "./packages/vtm";
import type { Page } from "./packages/registry";
import { readSheet, writeSheet } from "./sections";
import { registerChat } from "./panels";
import { contextMenu, resolve, copyText } from "./commands";
import { roll, rollMode, parseDice } from "./dice";
import type { Workspace } from "./storage";
import { isType } from "./packages/policy";
import "./chat.css";

import { dieColor } from "./profile";
import { face, followIdentity } from "./identity";
import {
  bindDice,
  animateRoll,
  animateAction,
  prefs,
  type Player as Contact,
} from "./players";
import {
  rollDeferredDamage,
  amount,
  type Card,
  type RequestAction,
} from "./actions";
export type Entry = {
  card?: Card;
  id: string;
  at: number;
  who: string;
  actor?: string;
  sender?: string;
  dice?: string;
  finish?: string;
  token?: string;
  board?: string;
  recipient?: string;
  kind: "chat" | "roll" | "event" | "action";
  text?: string;
  emote?: boolean;
  hungerDice?: number;
  caption?: string;
  audience: string;
  to?: string;
  roll?: ReturnType<typeof roll>;
};
type Session = {
  feed: Entry[];
  contacts: Contact[];
  me: Contact;
  send: (m: Record<string, unknown>) => number;
};
let session: Session | undefined,
  refresh = () => {},
  key = "",
  local: Entry[] = [],
  speaker = "",
  visibility = "public";
export function syncChat(next: Session) {
  session = next;
  refresh();
}
function append(entry: Partial<Entry>, animate = true) {
  local.push({
    id: crypto.randomUUID(),
    at: Date.now(),
    who:
      document.querySelector<HTMLOptionElement>(
        "#chatPanel select[aria-label='Speak as'] option:checked",
      )?.text ?? "GM",
    actor: speaker,
    dice: dieColor(prefs),
    finish: prefs.finish,
    kind: "roll",
    audience: visibility,
    ...entry,
  });
  if (entry.roll) {
    if (animate)
      animateRoll(
        entry.roll.values,
        entry.roll.label,
        true,
        undefined,
        entry.hungerDice,
      );
    window.dispatchEvent(
      new CustomEvent("workspace-roll", { detail: entry.roll }),
    );
  }
  if (!animate) return;
  persistLocal();
}
function persistLocal() {
  local = local.slice(-500);
  try {
    localStorage.setItem(key, JSON.stringify(local));
  } catch {
    console.warn("Chat storage full");
  }
  refresh();
}
export function rollAudience() {
  return (
    document.querySelector<HTMLOptionElement>(
      "#chatPanel select[aria-label='Message and roll visibility'] option:checked",
    )?.text ?? "Everyone"
  );
}
export function submitAction(
  req: RequestAction,
  offline: () => Card,
  who: string,
) {
  if (session) {
    if (!session.send({ ...req, op: "action", ...audience() }))
      throw Error("Action not sent. Check your connection and saved changes.");
    return;
  }
  const card = offline();
  append({
    who,
    kind: "action",
    actor: req.actor,
    board: req.board,
    token: req.token,
    card,
  });
  animateAction(card);
}
export function approveEffect(
  entry: Entry,
  token: string,
  half: boolean,
  offline: () => void,
) {
  if (session) {
    session.send({
      op: "applyEffect",
      entry: entry.id,
      board: entry.board,
      token,
      half,
    });
    return;
  }
  offline();
  persistLocal();
}
export function recordInitiative(
  board: string,
  rows: import("./events").Participant[],
  tokens: import("./model").Token[],
) {
  if (session || !rows.length) return;
  for (const row of rows) {
    const t = tokens.find((t) => t.id === row.id)!;
    append(
      {
        actor: undefined,
        board,
        token: t.id,
        who: t.name,
        caption: "Initiative",
        audience: t.hidden ? "gm" : "public",
        roll: {
          label: "1d20" + ((row.bonus ?? 0) > 0 ? "+" : "") + (row.bonus || ""),
          values: [row.die!],
          total: row.score!,
        },
      },
      false,
    );
  }
  persistLocal();
  animateRoll(
    rows.map((r) => r.die!),
    "d20",
  );
}
export function recordEvent(text: string) {
  if (!session && text)
    append({ kind: "event", who: "Combat", audience: "public", text });
}
export function submitV5(w: Workspace, page: Page, test: Test) {
  if (
    w.preview ||
    !w.editable(page) ||
    document.body.dataset.role === "spectator"
  )
    throw Error("View only");
  if (session) {
    if (!session.send({ op: "roll", actor: page.id, v5: test, ...audience() }))
      throw Error("Reconnect to roll.");
    return;
  }
  const data = readSheet(w, page);
  const { changed, ...result } = testV5(data, test);
  if (changed) {
    writeSheet(w, page, data);
    w.commit(page);
  }
  append({ ...result, actor: page.id, who: page.title });
  return result;
}
export function submitDice(
  expr: string,
  mode = 0,
  actor?: { id: string; title: string; token?: string; board?: string },
  caption?: string,
  scope = audience(),
) {
  if (
    document.body.dataset.role === "spectator" ||
    document.querySelector(".exitPreview")
  )
    throw Error("View only");
  const dice = parseDice(expr);
  if (mode && (dice.sides !== 20 || dice.count !== 1))
    throw Error("Use one d20 for advantage or disadvantage.");
  if (session) {
    if (
      !session.send({
        op: "roll",
        ...scope,
        actor: actor?.id ?? speaker,
        token: actor?.token,
        board: actor?.board,
        expr: dice.label,
        mode,
        caption,
      })
    )
      throw Error("Reconnect to roll.");
    return;
  }
  const result = rollMode(expr, mode);
  append({
    roll: result,
    caption,
    ...(actor
      ? {
          who: actor.title,
          actor: actor.id,
          token: actor.token,
          board: actor.board,
        }
      : {}),
  });
  return result;
}
function audience() {
  return visibility.startsWith("@")
    ? { audience: "whisper", recipient: visibility.slice(1) }
    : { audience: visibility };
}
function make<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  text = "",
) {
  const n = document.createElement(tag);
  n.textContent = text;
  host.append(n);
  return n;
}
export function setupChat(w: Workspace) {
  bindDice(w);
  const panel = document.createElement("aside");
  panel.id = "chatPanel";
  panel.ariaLabel = "Campaign chat";
  const settings = make(panel, "div");
  settings.className = "chatPrefs";
  for (const [name, label] of [
    ["compactChat", "Compact"],
    ["muteChat", "Mute messages"],
  ]) {
    const key = "gummer." + name,
      button = make(settings, "button", label);
    function apply(on: boolean) {
      button.setAttribute("aria-pressed", String(on));
      panel.classList.toggle(name, on);
    }
    apply(localStorage.getItem(key) === "true");
    button.onclick = () => {
      const on = button.getAttribute("aria-pressed") !== "true";
      apply(on);
      localStorage.setItem(key, String(on));
    };
  }
  const log = make(panel, "div");
  log.setAttribute("role", "log");
  log.className = "chatLog";
  const jump = make(panel, "button");
  jump.className = "jumpLatest";
  let unread = 0,
    signature = "";
  function badge(count: number) {
    unread = count;
    panel.dataset.unread = count ? String(count) : "";
    for (const tab of document.querySelectorAll<HTMLElement>(
      "#chatTab,.chatToggle",
    ))
      tab.dataset.unread = count ? String(count) : "";
    jump.hidden = !count;
    jump.textContent = count + " new · Jump to latest ↓";
  }
  badge(0);
  function latestMessage() {
    log.scrollTop = log.scrollHeight;
    badge(0);
  }
  jump.onclick = latestMessage;
  log.onscroll = () => {
    if (
      log.clientHeight &&
      log.scrollHeight - log.scrollTop - log.clientHeight < 30
    )
      badge(0);
  };
  const form = make(panel, "form"),
    options = make(form, "div"),
    as = make(options, "select"),
    to = make(options, "select");
  as.ariaLabel = "Speak as";
  to.ariaLabel = "Message and roll visibility";
  const row = make(form, "div"),
    input = make(row, "input");
  input.placeholder = "Message or /roll 2d6+3";
  input.title = "Link a page with [[Page title]] or paste a page reference.";
  input.maxLength = 2000;
  input.ariaLabel = "Chat message";
  make(row, "button", "Send");
  const error = make(form, "small");
  error.role = "status";
  let previous = "",
    last = "";
  as.onchange = () => (speaker = as.value);
  to.onchange = () => (visibility = to.value);
  form.onsubmit = (e) => {
    e.preventDefault();
    let text = input.value.trim();
    if (!text) return;
    error.textContent = "";
    const who = as.selectedOptions[0].text;
    let scope = audience();
    try {
      const whisper = /^\/w\s+(?:"([^"]+)"|(\S+))\s+(.+)$/i.exec(text);
      if (whisper) {
        const found = session?.contacts.filter(
          (c) =>
            c.name.toLowerCase() === (whisper[1] || whisper[2]).toLowerCase(),
        );
        if (found?.length !== 1)
          throw Error("Choose a recipient in the visibility menu.");
        scope = { audience: "whisper", recipient: found[0].id };
        text = whisper[3];
      }
      const dice = /^\/(?:roll|r)\s+(.+)$/i.exec(text),
        emote = /^\/me\s+/i.test(text);
      if (dice) parseDice(dice[1]);
      else if (text.startsWith("/") && !emote)
        throw Error('Use /roll, /me or /w "Name" message');
      if (emote) text = text.slice(4).trim();
      if (dice) submitDice(dice[1], 0, undefined, undefined, scope);
      else if (session) {
        if (
          !session.send({
            ...scope,
            actor: speaker,
            op: "chat",
            text,
            emote,
          })
        )
          return;
      } else
        append({
          who,
          actor: speaker,
          kind: "chat",
          text,
          emote,
        });
      input.value = "";
      log.scrollTop = log.scrollHeight;
    } catch (err) {
      error.textContent = (err as Error).message;
    }
  };
  function update() {
    const id = session
      ? location.search + "." + session.me.id
      : (w.scope ??
        w.list.find((p) => p.typeId === "core.campaign")?.id ??
        "workspace");
    if (key !== "gummer.chat." + id) {
      key = "gummer.chat." + id;
      local = session ? [] : JSON.parse(localStorage.getItem(key) ?? "[]");
      last = previous = speaker = input.value = "";
      badge(0);
      visibility = "public";
    }
    const layout = JSON.parse(localStorage.getItem(key + ".layout") ?? "{}");
    registerChat({
      id: "chat",
      title: "Chat",
      scope: "campaign",
      content: panel,
      defaults: {
        dock: layout.position?.toLowerCase() ?? "right",
        open: layout.manual ? layout.open : innerWidth > 840,
      },
      onOpen: () => {
        latestMessage();
        if (!form.hidden) input.focus();
      },
    });
    form.hidden = !!w.preview || document.body.dataset.role === "spectator";
    if (previous !== (w.activePC ?? "")) {
      previous = w.activePC ?? "";
      speaker = previous;
    }
    const actors = w.list.filter((p) =>
      w.referee
        ? ["core.pc", "core.npc", "core.generic"].some((t) =>
            isType(p.typeId, t),
          )
        : isType(p.typeId, "core.pc") &&
          (p as { right?: string }).right === "owner",
    );
    as.replaceChildren(
      new Option(prefs.display || session?.me.name || "GM", ""),
    );
    for (const p of actors) as.add(new Option(p.title, p.id));
    as.value = speaker;
    if (as.selectedIndex < 0) as.value = speaker = "";
    to.replaceChildren(
      new Option("Everyone", "public"),
      new Option("GM + me", "gm"),
      new Option("Only me", "self"),
    );
    if (session) {
      to.add(new Option("Blind · GM only", "blind"));
      for (const c of session.contacts)
        if (c.id !== session.me.id)
          to.add(new Option("Whisper · " + c.name, "@" + c.id));
    }
    to.value = visibility;
    if (to.selectedIndex < 0) to.value = visibility = "self";
    const entries = session?.feed ?? local;
    const latest = entries.at(-1)?.id ?? "empty";
    const stamp = JSON.stringify([
      entries.map((e) => [
        e.id,
        e.card?.lines.length,
        e.card?.targets.map((t) => t.applied),
      ]),
      session?.contacts,
      prefs,
      w.list.map((p) => [p.id, p.revision]),
    ]);
    if (last === latest && signature === stamp) return;
    signature = stamp;
    const index = entries.findIndex((e) => e.id === last);
    const added =
      last === "empty"
        ? entries.length
        : index < 0
          ? 0
          : entries.length - index - 1;
    const follow =
      !last ||
      (log.clientHeight > 0 &&
        log.scrollHeight - log.scrollTop - log.clientHeight < 30);
    if (last && added) badge(follow ? 0 : unread + added);
    const offset = log.scrollTop;
    last = latest;
    log.replaceChildren();
    if (!entries.length)
      make(log, "small", "Messages and dice rolls appear here.");
    let prev: Entry | undefined;
    for (const item of entries) {
      const block = make(log, "section");
      block.tabIndex = 0;
      block.oncontextmenu = (e) =>
        contextMenu(
          e,
          resolve(w, { kind: "message", id: item.id }, [
            { label: "Copy message", run: () => copyText(block.innerText) },
            {
              label: "Use dice expression",
              visible: () =>
                !!item.roll && item.hungerDice === undefined && !form.hidden,
              run: () => {
                input.value =
                  "/roll " + item.roll!.label.replace(/ (ADV|DIS)$/, "");
                input.focus();
              },
            },
            {
              label: "Quote in chat",
              visible: () =>
                !form.hidden && item.audience === "public" && !!item.text,
              run: () => {
                input.value = "“" + item.text + "” — " + item.who + " ";
                input.focus();
              },
            },
          ]),
        );
      if (item.kind === "event") {
        block.className = item.text?.includes("Round ")
          ? "roundDivider"
          : "combatEvent";
        make(block, "b", item.text);
        prev = undefined;
        continue;
      }
      const page = w.pages.get(item.actor ?? "");
      const token = w.boards
        .get(item.board ?? "")
        ?.tokens.find((t) => t.id === item.token);
      const player = session
        ? session.contacts.find((p) => p.id === item.sender)
        : { ...prefs, id: "local", name: "GM" };
      const grouped =
        prev &&
        prev.kind === item.kind &&
        !prev.card &&
        !item.card &&
        prev.sender === item.sender &&
        prev.who === item.who &&
        prev.actor === item.actor &&
        prev.token === item.token &&
        prev.audience === item.audience &&
        prev.recipient === item.recipient &&
        item.at - prev.at < 180000;
      prev = item;
      const line = make(block, "div");
      if (grouped) block.className = "continued";
      else {
        const action = page
          ? () => followIdentity(page)
          : token
            ? () =>
                document
                  .querySelector("#content.full .tabletop")
                  ?.dispatchEvent(
                    new CustomEvent("locate-token", { detail: token.id }),
                  )
            : session && player && player.id !== session.me.id && !form.hidden
              ? () => {
                  to.value = visibility = "@" + player.id;
                  input.focus();
                }
              : undefined;
        line.append(
          face(w, {
            page,
            token,
            player: item.actor || item.token ? undefined : player,
            action,
            title: page
              ? "Open " + page.title
              : token
                ? "Locate " + token.name
                : action
                  ? "Whisper to " + player?.name
                  : item.who,
          }),
        );
        const name = make(line, "b", item.who);
        if (player?.color)
          name.style.color =
            "color-mix(in srgb," + player.color + " 65%,var(--ink))";
        if (player && (item.actor || item.token || (session && player.display)))
          make(
            line,
            "small",
            !item.actor && !item.token
              ? "@" + player.name
              : player.display && player.display !== player.name
                ? player.display + " (@" + player.name + ")"
                : player.name,
          );
      }
      make(
        line,
        "time",
        new Date(item.at).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      );
      if (!grouped && item.audience !== "public")
        make(
          block,
          "small",
          item.to
            ? "Whisper to " + item.to
            : item.audience === "self"
              ? "Only me"
              : item.audience === "blind"
                ? "Blind · GM only"
                : "GM + sender",
        );
      function die(
        parent: HTMLElement,
        v: number,
        label: string,
        dropped = false,
      ) {
        const sides = Number(/d(\d+)/i.exec(label)?.[1] ?? 0);
        const chip = make(parent, "span", String(v));
        chip.className = "faceDie d" + sides + (dropped ? " discarded" : "");
        chip.style.setProperty("--die", item.dice || "#287468");
        chip.dataset.finish = item.finish || "Polished";
        chip.title = "d" + sides + " · " + v + (dropped ? " (discarded)" : "");
        if (sides === 20 && !dropped && (v === 1 || v === 20)) {
          chip.classList.add(v === 20 ? "natural" : "fumble");
          chip.title = "Natural " + v;
        }
        return chip;
      }
      if (item.card) {
        const card = item.card,
          box = make(block, "article");
        box.className = "actionCard";
        make(box, "small", card.group);
        make(box, "b", card.name);
        for (const target of card.targets) {
          const line = make(box, "div");
          const t = w.boards
            .get(item.board ?? "")
            ?.tokens.find((t) => t.id === target.id);
          const page = w.pages.get(target.page ?? "");
          line.append(
            "→ ",
            face(w, {
              token: t,
              page,
              title: target.name,
              action: page
                ? () => followIdentity(page)
                : t
                  ? () =>
                      document
                        .querySelector("#content.full .tabletop")
                        ?.dispatchEvent(
                          new CustomEvent("locate-token", { detail: t.id }),
                        )
                  : undefined,
            }),
            target.name,
          );
          if (target.verdict) make(line, "strong", target.verdict);
          if (
            card.response &&
            t &&
            page &&
            !w.preview &&
            (w.referee || page.id === w.activePC)
          ) {
            const respond = make(line, "button", card.response.label);
            respond.onclick = () =>
              window.dispatchEvent(
                new CustomEvent("action-follow", {
                  detail: { entry: item, target: t.id, response: true },
                }),
              );
          }
        }
        for (const s of card.lines) {
          const r = s.roll;
          make(box, "small", s.label + " · " + r.label);
          const bonus = Number(/([+-]\d+)/.exec(r.label)?.[1] ?? 0);
          const calc = make(box, "strong");
          const keep = r.label.endsWith(" ADV")
            ? Math.max(...r.values)
            : r.label.endsWith(" DIS")
              ? Math.min(...r.values)
              : undefined;
          r.values.forEach((v, i) => {
            if (i) calc.append(keep !== undefined ? ", " : " + ");
            die(
              calc,
              v,
              r.label,
              keep !== undefined && i !== r.values.indexOf(keep),
            );
          });
          calc.append(
            (bonus > 0 ? " + " + bonus : bonus < 0 ? " − " + -bonus : "") +
              " = " +
              r.total,
          );
        }
        if (card.note) make(box, "p", card.note);
        const follow = (label: string, target?: string, half = false) => {
          const button = make(box, "button", label);
          button.onclick = () =>
            window.dispatchEvent(
              new CustomEvent("action-follow", {
                detail: { entry: item, target, half },
              }),
            );
        };
        if (
          !form.hidden &&
          card.deferredDamage?.length &&
          card.request &&
          (w.referee || item.sender === session?.me.id)
        ) {
          const button = make(box, "button", "Roll damage anyway");
          button.onclick = () => {
            if (session) {
              session.send({ op: "rollDamage", entry: item.id });
            } else if (card.deferredDamage) {
              animateAction({ ...card, lines: rollDeferredDamage(card) });
              persistLocal();
            }
          };
        }
        const change = amount(card);
        if (change)
          for (const t of card.targets) {
            if (t.applied !== undefined) {
              make(box, "small", t.name + " · applied " + t.applied);
              continue;
            }
            if (!t.page || !w.referee || w.preview) continue;
            const suffix = card.targets.length > 1 ? " · " + t.name : "";
            follow(
              (change > 0 ? "Apply healing" : "Apply damage") + suffix,
              t.id,
            );
            if (change < -1) follow("Half" + suffix, t.id, true);
          }
        if (
          !form.hidden &&
          card.request &&
          (w.referee || item.sender === session?.me.id)
        )
          follow("Roll again");
      } else if (item.roll) {
        const r = item.roll,
          card = make(block, "div");
        card.className = "chatRoll";
        const label = make(card, "span", item.caption || r.label);
        if (item.caption)
          make(
            label,
            "small",
            r.label +
              (item.hungerDice ? " · " + item.hungerDice + " Hunger" : ""),
          );
        const pool = make(label, "div");
        pool.className = "rollPool";
        const keep = r.label.endsWith(" ADV")
          ? Math.max(...r.values)
          : r.label.endsWith(" DIS")
            ? Math.min(...r.values)
            : undefined;
        r.values.forEach((v, i) => {
          const chip = die(
            pool,
            v,
            r.label,
            keep !== undefined && i !== r.values.indexOf(keep),
          );
          if (i >= r.values.length - (item.hungerDice ?? 0)) {
            chip.style.setProperty("--die", "#ab1837");
            chip.title = "Hunger · " + v;
            chip.classList.add("hungerDie");
          }
        });
        card.style.borderLeft =
          "3px solid " + (item.dice || player?.color || "var(--mint)");
        if (r.values.length !== 1 || r.values[0] !== r.total)
          make(card, "strong", String(r.total));
      } else {
        const body = make(block, item.emote ? "em" : "span");
        if (item.actor || item.token) body.className = "speech";
        const text = item.text ?? "";
        let at = 0;
        for (const m of text.matchAll(
          /gummer:\/\/page\/([\w%.-]+)(?:#([\w%-]+))?|\[\[([^\]]+)\]\]/g,
        )) {
          let ref: import("./packages/registry").Page | undefined,
            id: string | undefined;
          try {
            ref = m[3]
              ? w.list.find((p) => p.title.toLowerCase() === m[3].toLowerCase())
              : w.pages.get(decodeURIComponent(m[1]));
            id = m[2] ? decodeURIComponent(m[2]) : undefined;
          } catch {
            continue;
          }
          if (!ref) continue;
          body.append(text.slice(at, m.index));
          const link = make(body, "button");
          link.append(face(w, { page: ref }), ref.title);
          link.onclick = () => followIdentity(ref!, id);
          at = m.index! + m[0].length;
        }
        body.append(text.slice(at));
      }
    }
    log.scrollTop = follow ? log.scrollHeight : offset;
  }
  window.addEventListener("players-update", () => {
    if (!session) update();
  });
  refresh = update;
  return update;
}
