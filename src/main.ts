import "./collections.css";
import { collection, details, saveType } from "./collections";
import { search } from "./catalog";
import "./style.css";
import "./workspace.css";
import "./access.css";
import { brand } from "./brand";
import {
  createIcons,
  PanelLeft,
  PanelLeftClose,
  FileText,
  Map as MapIcon,
  ChevronRight,
  Plus,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  NotebookPen,
  Ellipsis,
  X,
  Sun,
  Moon,
  Search,
  Database,
} from "lucide";
import { Workspace } from "./storage";
import {
  definition,
  types,
  descendants,
  type Page,
  type View,
} from "./packages/registry";
import { editDocument } from "./editor";
import { $, click, dialog, input, modal, mountBoard, notify } from "./tabletop";
const icons = () => {
  for (const root of document.querySelectorAll(
    "#sidebar,#bar,#sub,.kind,#results",
  ))
    createIcons({
      root,
      icons: {
        PanelLeft,
        PanelLeftClose,
        FileText,
        Map: MapIcon,
        ChevronRight,
        Plus,
        ArrowLeft,
        ArrowRight,
        BookOpen,
        NotebookPen,
        Ellipsis,
        X,
        Sun,
        Moon,
        Search,
        Database,
      },
    });
};
const ws = new Workspace();
let dispose = () => {};
const back: string[] = [],
  forward: string[] = [];
function button(
  host: HTMLElement,
  title: string,
  icon: string,
  fn: () => void,
  label = "",
) {
  const el = document.createElement("button");
  el.title = title;
  el.setAttribute("aria-label", title);
  if (icon) {
    const i = document.createElement("i");
    i.dataset.lucide = icon;
    el.append(i);
  }
  if (label) {
    const s = document.createElement("span");
    s.textContent = label;
    el.append(s);
  }
  el.onclick = fn;
  host.append(el);
  return el;
}
function toggleSidebar() {
  ws.layout.collapsed = !ws.layout.collapsed;
  ws.commit();
  chromeUI();
  $(ws.layout.collapsed ? "reveal" : "hide").focus();
}
function open(p: Page, view?: View, record = true) {
  dialog.close();
  const l = ws.layout;
  if (record && l.active !== p.id && ws.pages.has(l.active)) {
    back.push(l.active);
    forward.length = 0;
  }
  if (!l.tabs.includes(p.id)) l.tabs.push(p.id);
  l.active = p.id;
  if (view) l.views[p.id] = view;
  for (let id = p.parentId; id; id = ws.pages.get(id)?.parentId ?? null)
    l.closed = l.closed.filter((c) => c !== id);
  if (innerWidth < 760) l.collapsed = true;
  ws.commit();
  render();
  if (mode(p) !== "board") $("content").focus({ preventScroll: true });
}
function historyMove(from: string[], to: string[]) {
  while (from.length) {
    const p = ws.pages.get(from.pop()!);
    if (p) {
      to.push(ws.active.id);
      open(p, undefined, false);
      return;
    }
  }
  chromeUI();
}
function closeTab(p: Page) {
  const l = ws.layout;
  if (l.tabs.length < 2) return;
  const n = l.tabs.indexOf(p.id);
  l.tabs.splice(n, 1);
  if (l.active === p.id) open(ws.pages.get(l.tabs[Math.max(0, n - 1)])!);
  else {
    ws.commit();
    chromeUI();
  }
}
function parentSelect(selected: string | null, exclude?: Page) {
  const el = $("parent") as HTMLSelectElement;
  el.add(new Option("Workspace", ""));
  const skip = exclude ? descendants(ws.list, exclude.id) : [];
  for (const page of ws.list)
    if (!skip.includes(page)) el.add(new Option(page.title, page.id));
  el.value = selected ?? "";
}
function create(parent: string | null = ws.active.parentId) {
  modal(
    "New page",
    '<input id="ptitle" aria-label="Page title" maxlength="60" required placeholder="Untitled"><label>Type<select id="kind"></select></label><label>Inside<select id="parent"></select></label><button class="accent">Create page</button>',
    () => {
      const title = input("ptitle").value.trim();
      if (!title) return;
      open(
        ws.create(input("kind").value, title, input("parent").value || null),
      );
    },
  );
  for (const [k, t] of types)
    ($("kind") as HTMLSelectElement).add(new Option(t.label, k));
  parentSelect(parent);
  input("ptitle").focus();
}
function manage(p: Page) {
  modal(
    "Page settings",
    '<input id="ptitle" aria-label="Page title" maxlength="60" required><label>Move to<select id="parent"></select></label><button class="accent">Save changes</button><button type="button" id="asType">Save as page type</button><button type="button" id="child">Add child page</button><button type="button" id="copyPage">Duplicate with children</button><button type="button" class="danger" id="removePage">Delete page</button>',
    () => {
      const title = input("ptitle").value.trim();
      if (!title) return;
      p.title = title;
      const type = input("retype")?.value;
      if (type && type !== p.typeId) {
        p.typeId = type;
        for (const key of ws.schema.templates.find((t) => t.id === type)
          ?.fields ?? [])
          p.properties[key] ??= null;
      }
      p.parentId = input("parent").value || null;
      ws.commit(p);
      open(p);
    },
  );
  input("ptitle").value = p.title;
  parentSelect(p.parentId, p);
  if (!p.boardId && !p.database) {
    const wrap = document.createElement("label");
    wrap.textContent = "Page type";
    const kind = document.createElement("select");
    for (const [id, type] of types)
      if (!["table.scene", "core.database"].includes(id))
        kind.add(new Option(type.label, id));
    kind.value = p.typeId;
    kind.id = "retype";
    wrap.append(kind);
    input("ptitle").after(wrap);
  }
  click("asType", () => saveType(ws, p));
  click("child", () => create(p.id));
  click("copyPage", () => open(ws.duplicate(p)));
  click("removePage", () => {
    const n = descendants(ws.list, p.id).length;
    modal(
      "Delete " + n + " page" + (n === 1 ? "?" : "s?"),
      '<div>This includes any nested pages and owned boards. This cannot be undone.</div><button id="confirmDelete" type="button" class="danger">Delete permanently</button>',
    );
    click("confirmDelete", () => {
      ws.remove(p);
      ws.layout.tabs = ws.layout.tabs.filter((id) => ws.pages.has(id));
      const target =
        ws.active ??
        ws.pages.get(p.parentId ?? "") ??
        ws.list[0] ??
        ws.create("core.page", "Untitled", null);
      open(target);
    });
  });
}
function follow(page: Page, id?: string) {
  open(page, id ? "document" : undefined);
  if (id)
    requestAnimationFrame(() => {
      const node = document.querySelector<HTMLElement>(
        '.prose [data-id="' + CSS.escape(id) + '"]',
      );
      if (node) {
        node.scrollIntoView({ block: "center" });
        node.animate(
          [
            { backgroundColor: "#56dbb453" },
            { backgroundColor: "transparent" },
          ],
          1600,
        );
      }
    });
}
function find() {
  modal(
    "Search workspace",
    '<input id="search" aria-label="Search workspace" placeholder="Pages, notes, properties…" autocomplete="off"><select id="searchScope" aria-label="Search scope"><option value="">Entire workspace</option></select><div id="results"></div>',
    () => document.querySelector<HTMLButtonElement>("#results button")?.click(),
  );
  const scope = $("searchScope") as HTMLSelectElement;
  for (const p of ws.list)
    if (p.typeId === "core.campaign") scope.add(new Option(p.title, p.id));
  const fill = () => {
    const results = $("results");
    results.replaceChildren();
    for (const h of search(ws, input("search").value, scope.value).slice(
      0,
      100,
    )) {
      const b = button(
        results,
        h.page.title,
        definition(h.page).icon,
        () => follow(h.page, h.blockId),
        h.page.title,
      );
      b.type = "button";
      const note = document.createElement("small");
      note.textContent =
        h.label + (h.context !== h.page.title ? " · " + h.context : "");
      b.append(note);
      b.removeAttribute("aria-label");
    }
    if (!results.childElementCount) results.textContent = "No matches";
    icons();
  };
  input("search").oninput = scope.onchange = fill;
  const navigate = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = Array.from($("results").querySelectorAll("button"));
    const index = list.findIndex((b) => b === e.target);
    const next = index + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) input("search").focus();
    else list[Math.min(next, list.length - 1)]?.focus();
  };
  input("search").onkeydown = $("results").onkeydown = navigate;
  input("search").focus();
  fill();
}
function mode(p: Page) {
  return p.boardId || p.database
    ? (ws.layout.views[p.id] ?? definition(p).defaultView)
    : "document";
}
function chromeUI() {
  const l = ws.layout,
    active = ws.active;
  document.body.classList.toggle("light", l.light);
  $("pageHeading").textContent = active.title + " · " + mode(active);
  $("desk").inert = innerWidth < 760 && !l.collapsed;
  $("reveal").setAttribute("aria-expanded", String(!l.collapsed));
  document.title = active.title + " · Gummer";
  $("workspace").classList.toggle("collapsed", l.collapsed);
  $("theme").innerHTML = l.light
    ? '<i data-lucide="moon"></i>'
    : '<i data-lucide="sun"></i>';
  input("next").disabled = !forward.some((id) => ws.pages.has(id));
  input("prev").disabled = !back.some((id) => ws.pages.has(id));
  for (const id of ["tree", "tabs", "crumbs", "modes"]) $(id).replaceChildren();
  function tree(parent: string | null, depth = 0) {
    for (const p of ws.list.filter((item) => item.parentId === parent)) {
      const row = document.createElement("div");
      row.className = "branch" + (active === p ? " chosen" : "");
      row.style.paddingLeft = depth * 14 + "px";
      const closed = l.closed.includes(p.id);
      const arrow = button(row, "Toggle children", "chevron-right", () => {
        l.closed = closed
          ? l.closed.filter((k) => k !== p.id)
          : [...l.closed, p.id];
        ws.commit();
        chromeUI();
        document.getElementById("branch-" + p.id)?.focus();
      });
      arrow.id = "branch-" + p.id;
      arrow.setAttribute("aria-expanded", String(!closed));
      arrow.setAttribute(
        "aria-label",
        (closed ? "Expand " : "Collapse ") + p.title,
      );
      arrow.className = closed ? "" : "down";
      if (!ws.list.some((c) => c.parentId === p.id))
        arrow.style.visibility = "hidden";
      const link = button(
        row,
        p.title,
        definition(p).icon,
        () => open(p),
        p.title,
      );
      if (p === active) link.setAttribute("aria-current", "page");
      button(row, "Page actions for " + p.title, "ellipsis", () => manage(p));
      button(row, "Add inside " + p.title, "plus", () => create(p.id));
      $("tree").append(row);
      if (!closed) tree(p.id, depth + 1);
    }
  }
  tree(null);
  for (const id of l.tabs) {
    const p = ws.pages.get(id);
    if (!p) continue;
    const tab = document.createElement("div");
    tab.className = "tab" + (p === active ? " selected" : "");
    const link = button(
      tab,
      p.title,
      definition(p).icon,
      () => open(p),
      p.title,
    );
    if (p === active) link.setAttribute("aria-current", "page");
    if (l.tabs.length > 1)
      button(tab, "Close " + p.title, "x", () => closeTab(p));
    $("tabs").append(tab);
  }
  const path: Page[] = [];
  let ancestor: Page | undefined = active;
  while (ancestor) {
    path.unshift(ancestor);
    ancestor = ws.pages.get(ancestor.parentId ?? "");
  }
  for (const p of path) {
    if (p !== path[0]) $("crumbs").append(" / ");
    button($("crumbs"), p.title, "", () => open(p), p.title);
  }
  if (active.boardId || active.database)
    for (const v of [
      "document",
      active.database ? "database" : "board",
    ] as const) {
      const label =
        v === "board" ? "Board" : v === "database" ? "Database" : "Document";
      const toggle = button(
        $("modes"),
        label,
        v === "board" ? "map" : v === "database" ? "database" : "file-text",
        () => open(active, v),
        label,
      );
      toggle.classList.toggle("on", mode(active) === v);
      toggle.setAttribute("aria-pressed", String(mode(active) === v));
    }
  icons();
  $("tabs")
    .querySelector(".selected")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function render() {
  dispose();
  dispose = () => {};
  const pane = $("content"),
    p = ws.active;
  pane.replaceChildren();
  pane.scrollTop = 0;
  chromeUI();
  pane.classList.toggle("full", mode(p) === "board");
  if (mode(p) === "board") {
    dispose = mountBoard(pane, ws, p, open, false);
    return;
  }
  const article = document.createElement("article");
  pane.append(article);
  const kind = definition(p);
  article.innerHTML =
    '<div class="kind"><i></i></div><input id="pageTitle" maxlength="60" aria-label="Document title"><div id="editor"></div>';
  article.querySelector("i")!.dataset.lucide = kind.icon;
  article.querySelector(".kind")!.append(kind.label);
  const title = input("pageTitle");
  title.value = p.title;
  title.onchange = () => {
    p.title = title.value.trim() || p.title;
    title.value = p.title;
    ws.commit(p);
    chromeUI();
  };
  title.onkeydown = (e) => {
    if (e.key === "Enter")
      $("editor").querySelector<HTMLElement>(".prose")?.focus();
  };
  icons();
  const extra = document.createElement("div");
  title.after(extra);
  if (mode(p) === "database") {
    article.classList.add("databasePage");
    collection(extra, ws, p, follow);
    return;
  }
  details(extra, ws, p, follow);
  try {
    dispose = editDocument($("editor"), ws, p, open, (q) => open(q, "board"));
  } catch (e) {
    console.error(e);
    $("editor").textContent =
      "This document could not be opened. Its saved content has been preserved.";
  }
}
async function start() {
  ws.status = (text) => {
    $("saved").textContent = ws.failed ? "Save stopped · options" : text;
    $("saved").classList.toggle("danger", ws.failed);
  };
  try {
    await ws.open();
    brand();
    if (!/Mac|iPhone|iPad/.test(navigator.platform))
      $("find").querySelector("kbd")!.textContent = "Ctrl K";
  } catch (e) {
    console.error(e);
    document.body.innerHTML =
      '<div class="error"><h2>Workspace could not open</h2><p>Your original data is still in local storage. Check browser storage access and close other Gummer windows before retrying.</p><button class="accent">Retry</button></div>';
    document.querySelector("button")!.onclick = () => location.reload();
    return;
  }
  if (innerWidth < 760) ws.layout.collapsed = true;
  click("saved", () => {
    if (ws.failed) {
      modal(
        "Changes are not saved",
        '<p>Storage may be full or another window saved a newer version. Export a recovery snapshot before reloading. A stale window cannot overwrite newer edits.</p><button type="button" id="recover">Download recovery JSON</button><button type="button" id="retry">Retry save</button>',
      );
      click("retry", () => {
        dialog.close();
        ws.failed = false;
        void ws.flush();
      });
      click("recover", () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([ws.snapshot()], { type: "application/json" }),
        );
        a.download = "Gummer-recovery.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 15000);
      });
    } else notify("Autosaves to this browser on this device");
  });
  click("prev", () => historyMove(back, forward));
  click("next", () => historyMove(forward, back));
  click("shade", toggleSidebar);
  click("hide", toggleSidebar);
  click("reveal", toggleSidebar);
  click("new", () => create());
  click("plusPage", () => create());
  click("newroot", () => create(null));
  click("more", () => manage(ws.active));
  click("find", find);
  click("theme", () => {
    ws.layout.light = !ws.layout.light;
    chromeUI();
    ws.commit();
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && !dialog.open && $("desk").inert) {
        e.preventDefault();
        toggleSidebar();
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !dialog.open
      ) {
        e.preventDefault();
        find();
      }
    },
    true,
  );
  window.addEventListener("page-tree", chromeUI);
  window.addEventListener("refresh-page", render);
  matchMedia("(max-width:759px)").addEventListener("change", (e) => {
    if (e.matches && !ws.layout.collapsed) toggleSidebar();
    else $("desk").inert = false;
  });
  window.addEventListener("beforeunload", (e) => {
    if (ws.unsaved) e.preventDefault();
  });
  ws.status("Saved locally");
  render();
}
start();
