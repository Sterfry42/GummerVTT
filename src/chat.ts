import { registerChat } from "./panels";
import { contextMenu, resolve, copyText } from "./commands";
import { roll, parseDice } from "./dice";
import type { Workspace } from "./storage";
import { isType } from "./packages/policy";
import "./chat.css";

type Contact = { id: string; name: string };
export type Entry = {
  id: string;
  at: number;
  who: string;
  actor?: string;
  kind: "chat" | "roll" | "event";
  text?: string;
  emote?: boolean;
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
function append(entry: Partial<Entry>) {
  local.push({
    id: crypto.randomUUID(),
    at: Date.now(),
    who:
      document.querySelector<HTMLOptionElement>(
        "#chatPanel select[aria-label='Speak as'] option:checked",
      )?.text ?? "GM",
    kind: "roll",
    audience: visibility,
    ...entry,
  });
  if (entry.roll) {
    window.dispatchEvent(
      new CustomEvent("workspace-roll", { detail: entry.roll }),
    );
  }
  local = local.slice(-500);
  try {
    localStorage.setItem(key, JSON.stringify(local));
  } catch {
    console.warn("Chat storage full");
  }
  refresh();
}
export function recordEvent(text: string) {
  if (!session && text)
    append({ kind: "event", who: "Combat", audience: "public", text });
}
export function recordRoll(
  result: ReturnType<typeof roll>,
  caption?: string,
  who?: string,
) {
  if (!session) append({ roll: result, caption, ...(who ? { who } : {}) });
}
function audience() {
  return visibility.startsWith("@")
    ? { audience: "whisper", recipient: visibility.slice(1) }
    : { audience: visibility };
}
export function rollContext() {
  return { ...audience(), actor: speaker };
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
  const panel = document.createElement("aside");
  panel.id = "chatPanel";
  panel.ariaLabel = "Campaign chat";
  const log = make(panel, "div");
  log.setAttribute("role", "log");
  log.className = "chatLog";
  const form = make(panel, "form"),
    options = make(form, "div"),
    as = make(options, "select"),
    to = make(options, "select");
  as.ariaLabel = "Speak as";
  to.ariaLabel = "Message and roll visibility";
  const row = make(form, "div"),
    input = make(row, "input");
  input.placeholder = "Message or /roll 2d6+3";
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
      if (session) {
        if (
          !session.send({
            ...scope,
            actor: speaker,
            ...(dice
              ? { op: "roll", expr: dice[1] }
              : { op: "chat", text, emote }),
          })
        )
          return;
      } else
        append({
          who,
          actor: speaker,
          ...(dice ? { roll: roll(dice[1]) } : { kind: "chat", text, emote }),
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
      visibility = "public";
    }
    const prefs = JSON.parse(localStorage.getItem(key + ".layout") ?? "{}");
    registerChat({
      id: "chat",
      title: "Chat",
      scope: "campaign",
      content: panel,
      defaults: {
        dock: prefs.position?.toLowerCase() ?? "right",
        open: prefs.manual ? prefs.open : !!w.layout.tabletop,
      },
      onOpen: () => {
        log.scrollTop = log.scrollHeight;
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
    as.replaceChildren(new Option(session?.me.name ?? "GM", ""));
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
    if (last === latest) return;
    const follow =
      !last || log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    const offset = log.scrollTop;
    last = latest;
    log.replaceChildren();
    if (!entries.length)
      make(log, "small", "Messages and dice rolls appear here.");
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
              visible: () => !!item.roll && !form.hidden,
              run: () => {
                input.value = "/roll " + item.roll!.label;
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
      const line = make(block, "div");
      make(line, "b", item.who);
      make(
        line,
        "time",
        new Date(item.at).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      );
      if (item.audience !== "public")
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
      if (item.roll) {
        const r = item.roll,
          card = make(block, "div");
        card.className = "chatRoll";
        const label = make(card, "span", item.caption || r.label);
        make(
          label,
          "small",
          (item.caption ? r.label + " · " : "") +
            "[" +
            r.values.join(", ") +
            "]",
        );
        make(card, "strong", String(r.total));
      } else make(block, item.emote ? "em" : "span", item.text);
    }
    log.scrollTop = follow ? log.scrollHeight : offset;
  }
  refresh = update;
  return update;
}
