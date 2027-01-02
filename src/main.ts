import { editArtwork } from "./artworkUI";
import { abilityPanel } from "./abilityUI";
import { grantCollection } from "./packages/abilities";
import { searchIndex } from "./searchTerms.ts";
import { sceneObjectsUI } from "./sceneObjects";
import { openPageSheet } from "./entityUI";
import { propertyField } from "./controls";
import { confirmAction } from "./popup";
import { pickEntry, movePage } from "./entryUI";
import {
  pageSource,
  requestCard,
  hidePreview,
  parseReference,
} from "./references";
import { Board, type Token } from "./model";
import { tracker } from "./tracker";
import { boardPanels, workspacePanels } from "./panels";
import {
  resolve,
  contextMenu,
  pickAction,
  copyText,
  reference,
  dismiss,
  shortcut,
} from "./commands";
import "./interaction.css";
import { joinHosted, lobby } from "./hosted";
import "./character";
import {
  lookup,
  collections,
  type Entry,
  type LibraryDatabase,
} from "./library";
import { builder, indexLibrary } from "./fiveUI";
import { buildVampire } from "./vtmUI";
import { v5, vampire } from "./packages/vtm";
import { pkg } from "./packages/revised";
import "./collections.css";
import { collection, details, propertyRows, saveType } from "./collections";
import {
  search,
  creationTypes,
  defaultType,
  viewType,
  type SavedView,
} from "./catalog";
import { matchesFor, commandsFor, type Command } from "./palette";
import { sheetFor } from "./entities";
import "./palette.css";
import "./style.css";
import "./workspace.css";
import "./access.css";
import "./play.css";
import "./studio.css";
import "./finish.css";
import "./shell.css";
import "./ui.css";
import { executable } from "./commands";
import { landing, appearance, chooseTheme } from "./home";
import { mountCards } from "./notecardUI";
import { words, readSheet } from "./sections";
import { entry } from "./library";

import { companion } from "./companion";
import { diceTray, diceMenu } from "./tray";
import { brand } from "./brand";
import {
  House,
  Pin,
  Dices,
  Glasses,
  createIcons,
  User,
  Users,
  Package,
  PanelLeft,
  PanelLeftClose,
  FileText,
  Map as MapIcon,
  ChevronRight,
  ChevronDown,
  ArrowUp,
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
import "./activities.css";
import {
  showShortcuts,
  $,
  click,
  dialog,
  input,
  modal,
  mountBoard,
  notify,
} from "./tabletop";
const icons = () => {
  for (const root of document.querySelectorAll(
    "#sidebar,#bar,#documents,#sub,.libraryCrumbs,.ruleTools,.kind,#results,#scenePicker",
  ))
    createIcons({
      root,
      icons: {
        House,
        Pin,
        Dices,
        Glasses,
        User,
        Users,
        Package,
        PanelLeft,
        PanelLeftClose,
        FileText,
        Map: MapIcon,
        ChevronRight,
        ChevronDown,
        ArrowUp,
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
import { face } from "./identity";
import { beginPlacement, placeable } from "./placement";
import { hasActions, sheetActions, setupActions } from "./actionUI";
import { setupChat } from "./chat";
let updateChat = () => {};
const ws = new Workspace();
let dispose = () => {};
let back: string[] = [],
  forward: string[] = [],
  otherBack: string[] = [],
  otherForward: string[] = [];
const scroll = new Map<string, number>();
let shown = "";
function scenePicker() {
  const trigger = $("boards");
  const menu = document.createElement("div");
  menu.id = "scenePicker";
  menu.popover = "auto";
  menu.innerHTML = `<div class="sceneLine"><input type="search" aria-label="Filter scenes" placeholder="Find a scene…" autofocus><button title="Show scene navigation" aria-label="Show scene navigation"><i data-lucide="pin"></i></button></div><div class="sceneList"></div><div class="sceneLine"><button id="makeScene">＋ New scene</button><button id="importScene">Import</button><button id="sample">Sample</button></div>`;
  if (!ws.referee) (menu.lastElementChild as HTMLElement).hidden = true;
  document.body.append(menu);
  const pos = trigger.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(innerWidth - 340, pos.left)) + "px";
  menu.style.top = pos.bottom + 6 + "px";
  menu.style.maxHeight = Math.max(120, innerHeight - pos.bottom - 16) + "px";
  const search = menu.querySelector("input")!;
  const list = menu.querySelector<HTMLElement>(".sceneList")!;
  const close = () => {
    if (menu.matches(":popover-open")) menu.hidePopover();
    menu.remove();
    trigger.setAttribute("aria-expanded", "false");
  };
  menu.ontoggle = (e) => {
    if (menu.isConnected && (e as ToggleEvent).newState === "closed") close();
  };
  menu.querySelector("button")!.onclick = () => {
    close();
    setFilter("scenes");
    workspacePanels?.controls.get("navigation")?.(true);
  };
  click("makeScene", () => {
    close();
    create();
  });
  for (const [id, evt] of [
    ["importScene", "import-scene"],
    ["sample", "sample-scene"],
  ]) {
    click(id, () => {
      close();
      trigger.closest(".tabletop")!.dispatchEvent(new Event(evt));
    });
  }
  function draw() {
    list.replaceChildren();
    const matchScene = searchIndex(search.value, ws);
    const paths = scenes()
      .map((p) => {
        const path: string[] = [];
        for (
          let node = ws.pages.get(p.parentId ?? "");
          node && node.id !== ws.scope;
          node = ws.pages.get(node.parentId ?? "")
        )
          path.unshift(node.title);
        return { p, folder: path.join(" / ") };
      })
      .filter(({ p, folder }) => matchScene(folder + " " + p.title) >= 0)
      .sort(
        (a, b) =>
          a.folder.localeCompare(b.folder) ||
          a.p.title.localeCompare(b.p.title),
      );
    let previous = "";
    for (const { p, folder } of paths) {
      if (folder && previous !== folder) {
        const h = document.createElement("small");
        h.textContent = folder;
        list.append(h);
      }
      previous = folder;
      const b = button(
        list,
        p.title,
        "map",
        () => {
          close();
          open(p, "board");
        },
        p.title,
      );
      bindPage(b, p);
      if (p === ws.active) b.setAttribute("aria-current", "page");
    }
    if (!paths.length) list.textContent = "No matching scenes";
    icons();
  }
  search.oninput = draw;
  search.onkeydown = (e) => {
    if (e.key === "Enter") list.querySelector("button")?.click();
  };
  draw();
  trigger.setAttribute("aria-expanded", "true");
  menu.showPopover();
  search.focus();
}
function chooseCard(p: Page = ws.active) {
  const headings =
    ws.docs
      .get(p.id)
      ?.content?.filter((n) => n.type === "heading" && words(n).trim()) ?? [];
  if (!headings.length) return requestCard(p.id);
  modal(
    "Add to Notecards",
    '<select id="sectionChoice" aria-label="Page or section"></select><button class="accent">Add</button>',
    () => {
      const heading = select.value || undefined;
      const blockId = select.selectedOptions[0]?.dataset.block;
      dialog.close();
      requestCard(p.id, heading, blockId);
    },
  );
  const select = $("sectionChoice") as HTMLSelectElement;
  select.add(new Option("Entire page", ""));
  for (const n of headings) {
    const choice = new Option(words(n), words(n));
    if (n.attrs?.id) choice.dataset.block = n.attrs.id;
    select.add(choice);
  }
}
function home() {
  if (ws.remote) {
    location.replace("/");
    return;
  }
  hidePreview();
  dismiss();
  refreshInspector = () => {};
  workspacePanels?.dispose();
  dispose();
  dispose = () => {};
  shown = "";
  $("content").replaceChildren();
  $("desk").inert = false;
  landing(ws, (id) => {
    ws.enterCampaign(id);
    back = [];
    forward = [];
    otherBack = [];
    otherForward = [];
    if (innerWidth < 760) ws.layout.collapsed = true;
    $("home").hidden = true;
    $("workspace").hidden = false;
    ws.commit();
    render();
  });
}

function scenes() {
  return ws.list.filter((p) => p.boardId);
}
function switchMode(tabletop: boolean, requested?: Page) {
  const l = ws.layout;
  if (!!l.tabletop === tabletop) return;
  if (!tabletop && !requested && ws.active.boardOnly)
    requested =
      ws.pages.get(ws.activePC ?? "") ?? ws.list.find((p) => !p.boardOnly);
  if (!tabletop && !requested && ws.active.boardOnly) return;
  window.dispatchEvent(new Event("workspace-mode"));
  const target = ws.changePerspective(tabletop, innerWidth < 760, requested);
  [back, otherBack] = [otherBack, back];
  [forward, otherForward] = [otherForward, forward];

  if (!target) {
    ws.commit();
    render();
    return;
  }
  open(target, undefined, false);
}
function button(
  host: HTMLElement,
  title: string,
  icon: string,
  fn: (event: MouseEvent) => void,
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
  workspacePanels?.toggle("navigation");
}
function setFilter(value: string) {
  (ws.layout.navigationFilter ??= {})[ws.scope ?? "local"] = value;
  ws.commit();
  chromeUI();
}
function open(p: Page, view?: View, record = true) {
  dialog.close();
  if (!ws.list.includes(p) && !ws.list.includes(ws.owner(p.id)?.root!)) {
    notify("Open this page from its campaign");
    return;
  }
  if (p.boardOnly) {
    if (!ws.tabletopEnabled) return;
    view = "board";
  }
  if (view === "board" && !ws.tabletopEnabled) view = "document";
  const l = ws.layout;
  if (view === "board" && p.boardId && !l.tabletop) return switchMode(true, p);
  if (l.tabletop && (!p.boardId || view === "document")) {
    if (view === "document") l.views[p.id] = "document";
    return switchMode(false, p);
  }
  if (
    record &&
    l.active !== p.id &&
    ws.pages.has(l.active) &&
    !ws.owner(l.active)
  ) {
    back.push(l.active);
    forward.length = 0;
  }
  if (!ws.owner(p.id) && !l.tabs.includes(p.id)) l.tabs.push(p.id);
  l.active = p.id;
  if (view && view !== "board") l.views[p.id] = view;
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
    if (
      p &&
      ws.list.includes(p) &&
      p !== ws.active &&
      (!ws.layout.tabletop || p.boardId)
    ) {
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
function parentSelect(selected: string | null) {
  const el = $("parent") as HTMLSelectElement;
  if (ws.referee && !ws.scope) el.add(new Option("Workspace", ""));
  for (const page of ws.list)
    if (ws.editable(page) && (ws.referee || ws.personalParent(page.id)))
      el.add(new Option(page.title, page.id));
  el.value = selected ?? ws.scope ?? "";
}
function create(
  parent: string | null = ws.active.parentId,
  scene = ws.layout.tabletop,
  requested?: string,
) {
  if (!ws.referee) {
    if (scene || ws.preview || !ws.activePC) return;
    parent =
      ws.personalParent(parent) || ws.personalParent(ws.activePC) || null;
    if (!parent) return;
  }
  modal(
    scene ? "New scene" : "New page",
    '<input id="ptitle" aria-label="Page title" maxlength="60" required placeholder="Untitled"><label>Type<select id="kind"></select></label><label>Inside<select id="parent"></select></label><button class="accent">Create page</button>',
    () => {
      const title = input("ptitle").value.trim();
      if (!title) return;
      const p = ws.create(
        input("kind").value,
        title,
        input("parent").value || null,
      );
      if (requested && ws.layout.tabletop && sheetFor(ws, p.typeId)) {
        ws.commit(p);
        chromeUI();
        dialog.close();
        revealEntity(p);
      } else open(p);
    },
  );
  for (const [k, t] of creationTypes(ws))
    ($("kind") as HTMLSelectElement).add(new Option(t.label, k));
  input("kind").value =
    requested ?? defaultType(ws, ws.pages.get(parent ?? ""));
  if (requested) {
    const updateLabel = () => {
      dialog.querySelector(".accent")!.textContent =
        "Create " + types.get(input("kind").value)!.label;
    };
    input("kind").onchange = updateLabel;
    updateLabel();
  }
  if (scene) {
    input("kind").value = "table.scene";
    $("kind").parentElement!.hidden = true;
    $("kind").parentElement!.style.display = "none";
    dialog.querySelector(".accent")!.textContent = "Create scene";
  }
  parentSelect(parent);
  input("parent").onchange = () => {
    if (!requested && !scene)
      input("kind").value = defaultType(
        ws,
        ws.pages.get(input("parent").value),
      );
  };
  input("ptitle").focus();
}
function manage(p: Page) {
  if (!ws.referee) {
    notify("Page settings are managed by the GM");
    return;
  }
  modal(
    "Page settings",
    '<input id="ptitle" aria-label="Page title" maxlength="60" required><button class="accent">Save changes</button><button type="button" id="asType">Save as page type</button><button type="button" class="danger" id="removePage">Delete page</button>',
    () => {
      const title = input("ptitle").value.trim();
      if (!title) return;
      p.title = title;
      const type = input("retype")?.value;
      if (type && type !== p.typeId) {
        ws.applyType(p, type);
      }
      ws.commit(p);
      open(p);
    },
  );
  input("ptitle").value = p.title;
  if (p.id === ws.scope) {
    const add = button(
      dialog.querySelector("form")!,
      "Add campaign outline",
      "",
      async () => {
        if (
          !(await confirmAction(
            "Append Summary and three new databases to this campaign? Existing pages will stay where they are.",
          ))
        )
          return;
        ws.addCampaignOutline(p);
        ws.commit(p);
        open(p, "document");
      },
      "Add campaign outline",
    );
    add.type = "button";
    $("removePage").hidden = true;
  }
  if (p.id !== ws.scope && !p.boardId && !p.database) {
    const wrap = document.createElement("label");
    wrap.textContent = "Page type";
    const kind = document.createElement("select");
    for (const [id, type] of creationTypes(ws))
      if (!["core.campaign", "table.scene", "core.database"].includes(id))
        kind.add(new Option(type.label, id));
    if (![...kind.options].some((o) => o.value === p.typeId))
      kind.add(new Option(definition(p).label + " (current)", p.typeId));
    kind.value = p.typeId;
    kind.id = "retype";
    wrap.append(kind);
    input("ptitle").after(wrap);
  }
  if (p.templateUnlocked) {
    const protect = button(
      dialog.querySelector("form")!,
      "Restore template warnings",
      "",
      () => {
        delete p.templateUnlocked;
        ws.commit(p);
        dialog.close();
        notify("Template warnings restored");
      },
      "Restore template warnings",
    );
    protect.type = "button";
  }
  click("asType", () => saveType(ws, p));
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
      if (ws.layout.tabletop && !target.boardId) {
        const first = scenes()[0];
        if (first) open(first);
        else {
          dialog.close();
          ws.layout.active = target.id;
          ws.commit();
          render();
        }
      } else open(target);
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
function revealEntity(p: Page) {
  const shell = document.querySelector("#content.full .tabletop:not(.inline)");
  if (ws.layout.tabletop && shell && sheetFor(ws, p.typeId)) {
    shell.dispatchEvent(new CustomEvent("open-entity", { detail: p }));
    return;
  }
  if (sheetFor(ws, p.typeId)) openPageSheet(ws, p, open, render);
  else open(p);
}

function workspaceCommands() {
  const extra: Command[] = [
    {
      id: "workspace.shortcuts",
      label: "Help & keyboard shortcuts",
      run: showShortcuts,
    },
    { id: "workspace.home", label: "Go to Campaigns", run: home },
    {
      id: "workspace.appearance",
      label: "Change appearance",
      run: () => chooseTheme(ws),
    },
    {
      id: "workspace.sidebar",
      label: "Toggle Navigation",
      run: toggleSidebar,
      shortcut: "Mod+B",
    },
    {
      id: "workspace.summon",
      label: "Call McGummer",
      run: () => $("summon").click(),
    },
    {
      id: "workspace.search",
      label: "Search workspace",
      run: find,
      shortcut: "Mod+K",
    },
  ];
  if (!ws.remote)
    extra.push({
      id: "workspace.create",
      label: "Create New Campaign",
      run: () => {
        home();
        $("newCampaign").click();
      },
    });
  extra.push(
    ...pageActions(ws.active)
      .map((a) => ({
        rank: 3,
        page: ws.active,
        contextLabel: ws.active.title,
        ...a,
      }))
      .filter((a) => a.id !== "page.notebook" && a.id !== "page.tabletop"),
  );
  if (ws.enabled(v5) && ws.referee && !ws.preview)
    extra.push({
      id: "vtm.build",
      label: "Build V5 vampire character",
      run: () => buildVampire(ws, revealEntity),
    });
  if (ws.enabled(pkg)) {
    if (ws.referee)
      extra.push({
        id: "five.build",
        label: "Build 5e character",
        run: () => void builder(ws, revealEntity),
      });
  }
  if (ws.tabletopEnabled) {
    extra.push({
      id: "workspace.switch",
      label: ws.layout.tabletop ? "Switch to Notebook" : "Switch to Tabletop",
      run: () => switchMode(!ws.layout.tabletop),
    });
    if (ws.layout.tabletop && ws.active.boardId) {
      extra.push({
        id: "workspace.scene",
        label: "Switch scene",
        run: scenePicker,
      });
    }
  }
  extra.push(...(workspacePanels?.commands() ?? []));

  return resolve(ws, { kind: "workspace", page: ws.active }, extra);
}
function palette(commands = false) {
  let selected = 0;
  let options: (Command & {
    placeKey?: string;
    portraitPage?: Page;
    portraitToken?: import("./model").Token;
  })[] = [];
  const run = (index: number, alternate = false) => {
    const action = options[index];
    if (action && executable(action)) {
      dialog.close();
      if (alternate && action.placeKey) beginPlacement(action.placeKey);
      else action.run();
    }
  };
  modal(
    "Quick open",
    `
 <div id="palette">
 <div class="scopes"><button type="button" data-mode="${ws.layout.tabletop ? "entities" : "pages"}">Quick open</button><button type="button" data-mode="commands">Commands</button></div>
 <input id="paletteQuery" role="combobox" aria-autocomplete="list" aria-controls="suggestions" aria-expanded="true" autocomplete="off" spellcheck="false">
 <div id="suggestions" role="listbox" aria-label="Results"></div>
 <small>↑ ↓ Navigate　 Enter Choose · Shift+Enter Place / configure　 Esc Close</small></div>`,
    () => run(selected),
  );
  const field = input("paletteQuery"),
    list = $("suggestions");
  let mode = commands ? "commands" : ws.layout.tabletop ? "entities" : "pages";
  const buttons = [
    ...dialog.querySelectorAll<HTMLButtonElement>("[data-mode]"),
  ];
  const extra = workspaceCommands();
  document
    .querySelector("#content.full .tabletop")
    ?.dispatchEvent(new CustomEvent("get-commands", { detail: extra }));
  function highlight() {
    for (const [i, b] of [...list.children].entries())
      b.setAttribute("aria-selected", String(i === selected));
    const row = list.children[selected];
    if (row) {
      field.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView({ block: "nearest" });
    } else field.removeAttribute("aria-activedescendant");
  }
  function draw() {
    selected = 0;
    list.replaceChildren();
    for (const b of buttons)
      b.setAttribute("aria-pressed", String(mode === b.dataset.mode));
    const cmd = mode === "commands";
    $("modalTitle").textContent = cmd ? "Command palette" : "Quick open";
    field.placeholder = cmd
      ? "Type a command or dice expression…"
      : mode === "entities"
        ? "Entities, tokens, scenes or dice…"
        : "Pages, library entries or dice…";
    field.setAttribute("aria-label", field.placeholder);
    options = cmd
      ? commandsFor(
          ws,
          field.value,
          (id) => {
            const inside = ws.active.database ? ws.active.id : ws.scope || null;
            if (id === vampire) buildVampire(ws, revealEntity);
            else if (id === "five.pc" && ws.layout.tabletop)
              void builder(ws, revealEntity);
            else create(inside, id === "table.scene", id);
          },
          diceTray,
          extra,
        )
      : matchesFor(ws, field.value, mode === "entities").map(
          ({ page, hint, blockId }) => ({
            label: page.title,
            portraitPage: page,
            placeKey: placeable(ws, page.typeId) ? page.id : undefined,
            hint: [hint, ws.pages.get(page.parentId ?? "")?.title]
              .filter(Boolean)
              .join(" · "),
            run: () =>
              mode === "entities"
                ? revealEntity(page)
                : page.boardId
                  ? open(page, "document")
                  : follow(page, blockId),
          }),
        );
    if (!cmd) {
      const q = field.value.trim().toLowerCase();
      const matchName = searchIndex(q, ws);
      if (ws.layout.tabletop && q) {
        const board = ws.boards.get(ws.active.boardId ?? "");
        const shell = document.querySelector("#content.full .tabletop");
        options.unshift(
          ...(board?.tokens ?? [])
            .filter((t) => !t.instance && matchName(t.name) >= 0)
            .map((t) => ({
              label: t.name,
              portraitToken: t,
              hint: "Token · Current scene",
              run: () =>
                shell?.dispatchEvent(
                  new CustomEvent(
                    sheetFor(
                      ws,
                      ws.pages.get(t.target?.objectId ?? "")?.typeId ?? "",
                    )
                      ? "open-token"
                      : "locate-token",
                    { detail: t.id },
                  ),
                ),
            })),
        );
        options.push(
          ...scenes()
            .filter((p) => matchName(p.title) >= 0)
            .map((p) => ({
              label: p.title,
              hint: "Scene",
              run: () => open(p, "board"),
            })),
        );
      }
      if (/^(?:roll\s+)?\d*d\d/.test(q) || q === "roll dice")
        options.unshift(...commandsFor(ws, q, () => {}, diceTray).slice(0, 1));
      const hits = lookup(ws, field.value).map((e) => ({
        label: e.title,
        placeKey: placeable(ws, e.typeId) ? e.id : undefined,
        hint:
          e.group +
          " · " +
          (collections.get(e.packageId)?.title ?? e.packageId),
        run: () => openReference(e),
      }));
      options.splice(Math.min(6, options.length), 0, ...hits);
    }
    const ref = parseReference(ws, field.value);
    if (ref)
      options.unshift({
        label: "Go to " + ws.pages.get(ref.objectId)!.title,
        run: () =>
          follow(ws.pages.get(ref.objectId)!, ref.blockId ?? undefined),
      });
    if (options.some((o) => o.id === "vtm.build"))
      options = options.filter((o) => o.id !== "create." + vampire);
    if (!cmd) options = options.filter(executable);
    const query = field.value.trim();
    const wantsV5 =
      /^(?:(?:create|new|build|make) +)*(?:v5|vtm|vampire|v5 vampire|vtm v5|vampire v5)(?: +(?:character|builder|character builder))?$/i.test(
        query,
      );
    if (
      !cmd &&
      ws.enabled(v5) &&
      ws.referee &&
      !ws.preview &&
      (wantsV5 ||
        /^(?:(?:create|new|build|make) +)*(?:pc|character|character builder|builder)$/i.test(
          query,
        ))
    )
      options.unshift({
        label: "Build V5 vampire character",
        run: () => buildVampire(ws, revealEntity),
      });
    if (ws.layout.tabletop && ws.enabled(pkg) && !ws.preview && !wantsV5) {
      const artQuery =
        /^(?:(?:add|edit|upload|change) )?(?:token |character )?(?:portrait|artwork|image|picture|photo)$/i.test(
          query,
        );
      const pc =
        /^(?:(?:create|new|build|make)\s+)*(?:5e[ ·]+)?(?:pc|player character|character|character builder|builder)$/i.test(
          query,
        );
      const own = ws.pages.get(ws.activePC ?? "");
      if (pc && !ws.referee && own?.typeId === "five.pc" && ws.editable(own))
        options.unshift({
          label: "Build character · " + own.title,
          run: () => void builder(ws, revealEntity, own),
        });
      if (
        ws.referee &&
        (pc ||
          (!cmd &&
            !artQuery &&
            !options.length &&
            /^[\p{L}][\p{L}\p{M} .’'-]{0,59}$/u.test(query)))
      ) {
        const name = pc ? "" : query;
        options = options.filter((o) => o.id !== "five.build");
        options.unshift({
          label: name
            ? "Create character “" + name + "”"
            : "Create player character",
          hint: "5e · Character builder",
          run: () => void builder(ws, revealEntity, undefined, undefined, name),
        });
      }
      if (artQuery) {
        const pcs = ws.list
          .filter((p) => p.typeId === "five.pc" && ws.editable(p))
          .sort(
            (a, b) =>
              Number(b.id === ws.activePC) - Number(a.id === ws.activePC),
          );
        options.unshift(
          ...pcs.map((page) => ({
            label: "Edit portrait & token · " + page.title,
            portraitPage: page,
            run: () => editArtwork(ws, page),
          })),
        );
      }
    }
    if (!options.length) list.textContent = "No matches";
    options.forEach((option, i) => {
      const {
        label,
        portraitPage = option.page,
        portraitToken = option.token,
      } = option;
      const hint = [
        option.contextLabel,
        option.disabled || option.warning || option.description || option.hint,
      ]
        .filter(Boolean)
        .join(" · ");
      const el = document.createElement("button");
      el.type = "button";
      el.tabIndex = -1;
      el.id = "suggestion-" + i;
      el.disabled = !executable(option);
      if (hint) el.title = hint;
      if (option.warning) el.classList.add("warning");
      el.setAttribute("role", "option");
      const title = document.createElement("span");
      if (option.icon) title.append(option.icon(), " ");
      else if (portraitPage || portraitToken)
        title.append(
          face(ws, { page: portraitPage, token: portraitToken }),
          " ",
        );
      title.append(label);
      el.append(title);
      if (hint) {
        const info = document.createElement("small");
        info.textContent = hint;
        el.append(info);
      }
      el.onclick = (e) => run(i, e.shiftKey);
      list.append(el);
    });
    list.scrollTop = 0;
    highlight();
  }
  for (const b of buttons)
    b.onclick = () => {
      mode = b.dataset.mode!;
      draw();
      field.focus();
    };
  field.oninput = () => {
    if (mode !== "commands" && field.value.startsWith(">")) {
      mode = "commands";
      field.value = field.value.slice(1);
    }
    draw();
  };
  field.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) run(selected, e.shiftKey);
    } else if (options.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      selected =
        (selected + options.length + (e.key === "ArrowDown" ? 1 : -1)) %
        options.length;
      highlight();
    }
  };
  draw();
  field.focus();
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
  if (ws.layout.tabletop) {
    scope.add(new Option("Scenes only", "scenes", true, true), 0);
    input("search").placeholder = "Find a scene…";
  }
  const fill = () => {
    const onlyScenes = scope.value === "scenes";
    input("search").placeholder = onlyScenes
      ? "Find a scene…"
      : "Pages, notes, properties…";

    const results = $("results");
    results.replaceChildren();
    if (onlyScenes) {
      const term = input("search").value.trim().toLowerCase();
      const findScene = searchIndex(term, ws);
      for (const scene of scenes().filter((p) => findScene(p.title) >= 0)) {
        const b = button(
          results,
          scene.title,
          "map",
          () => open(scene, "board"),
          scene.title,
        );
        b.type = "button";
      }
    } else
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
    if (!scope.value)
      for (const e of lookup(ws, input("search").value)) {
        const b = button(
          results,
          e.title,
          "book-open",
          () => {
            dialog.close();
            openReference(e);
          },
          e.title + " · " + e.group,
        );
        b.type = "button";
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
  if (ws.layout.tabletop && p.boardId) return "board";
  return p.database && !grantCollection(p)
    ? (ws.layout.views[p.id] ?? definition(p).defaultView)
    : "document";
}
function moveTo(p: Page) {
  const skip = new Set(descendants(ws.list, p.id));
  const destinations = ws.list.filter(
    (page) => page.id !== p.parentId && !skip.has(page) && ws.editable(page),
  );
  const actions = destinations.map((page) => ({
    id: "page.move." + page.id,
    icon: () => face(ws, { page }),
    label: page.title,
    page,
    contextLabel: ws.pages.get(page.parentId ?? "")?.title,
    run: () => void movePage(ws, p.id, page),
  }));
  pickAction("Move “" + p.title + "” to…", [
    ...(!ws.scope && p.parentId
      ? [
          {
            id: "page.move.root",
            label: "Workspace",
            run: () => void movePage(ws, p.id, null),
          },
        ]
      : []),
    ...actions,
  ]);
}
function pageActions(p: Page) {
  const view =
    p.database?.views.find((v) => v.id === ws.layout.selected?.[p.id]) ??
    p.database?.views[0];
  const createEntry = (base: string, type: string, target?: SavedView) =>
    pickEntry(
      ws,
      p,
      () => window.dispatchEvent(new Event("refresh-page")),
      undefined,
      base,
      open,
      type,
      target,
    );
  const actions = resolve(ws, { kind: "page", page: p }, [
    {
      id: "page.item",
      label: "Add item",
      visible: () => p.typeId === "five.pc" && !!p.database && ws.editable(p),
      run: () => createEntry("core.item", "five.item"),
    },
    {
      id: "page.spell",
      label: "Add spell",
      visible: () => p.typeId === "five.pc" && !!p.database && ws.editable(p),
      run: () => createEntry("five.spell", "five.spell"),
    },
    {
      id: "page.link",
      label: "Add existing",
      visible: () =>
        p.typeId === "core.database" &&
        !!p.database?.explicitOnly &&
        ws.editable(p),
      run: () =>
        createEntry(viewType(view) ?? "", defaultType(ws, p, view), view),
    },
    {
      id: "page.move",
      label: "Move to…",
      visible: () => p.id !== ws.scope && ws.referee && !p.boardOnly,
      run: () => moveTo(p),
    },
    {
      id: "page.duplicate",
      priority: -1,
      label: "Duplicate…",
      visible: () =>
        p.id !== ws.scope &&
        ws.referee &&
        !p.boardOnly &&
        !definition(p).packageOnly,
      run: async () => {
        const count = descendants(ws.list, p.id).length - 1;
        if (
          count &&
          !(await confirmAction(
            "Duplicate “" +
              p.title +
              "” and " +
              count +
              " nested page" +
              (count === 1 ? "" : "s") +
              " as independent copies?",
            "Duplicate",
          ))
        )
          return;
        if (!ws.editable(p) || !ws.list.includes(p)) return;
        const copy = ws.duplicate(p);
        ws.commit(copy);
        open(copy);
      },
    },
    {
      id: "page.place",
      label: "Place on board",
      visible: () => placeable(ws, p.typeId),
      run: () => beginPlacement(p.id),
    },
    {
      id: "page.notebook",
      priority: 2,
      label: "Open in Notebook",
      visible: () =>
        !p.boardOnly && (ws.active !== p || mode(p) !== "document"),
      run: () => open(p, "document"),
    },
    {
      id: "page.tabletop",
      priority: 2,
      label: "Open in Tabletop",
      visible: () =>
        !!p.boardId &&
        ws.tabletopEnabled &&
        (ws.active !== p || mode(p) !== "board"),
      run: () => open(p, "board"),
    },
    {
      id: "page.sheet",
      priority: 3,
      label: "Open sheet",
      visible: () => !!sheetFor(ws, p.typeId) && !p.boardOnly,
      run: () => revealEntity(p),
    },
    {
      id: "page.reference",
      label: "Copy reference",
      run: () => copyText(reference(p)),
    },
    {
      id: "page.card",
      label: "Add to Notecards",
      visible: () => !p.boardOnly,
      run: () => chooseCard(p),
    },
    {
      id: "page.child",
      priority: 1,
      label: ws.layout.tabletop ? "Add scene" : "Add subpage",
      visible: () =>
        !p.boardOnly &&
        (ws.referee || (!ws.layout.tabletop && !!ws.personalParent(p.id))),
      run: () => create(p.id),
    },
    {
      id: "page.settings",
      priority: 1,
      label: "Page settings",
      visible: () => ws.referee,
      run: () => manage(p),
    },
  ]);
  return ws.owner(p.id)
    ? actions.filter((a) =>
        [
          "page.sheet",
          "page.card",
          "page.item",
          "page.spell",
          "page.link",
          "page.notebook",
        ].includes(a.id ?? ""),
      )
    : actions;
}
function bindPage(el: HTMLElement, p: Page) {
  if (ws.owner(p.id)) return;
  pageSource(el, ws, p);
  el.oncontextmenu = (e) => contextMenu(e, pageActions(p));
  el.addEventListener("keydown", (e) => {
    if (e.key === "F2" && ws.referee && e.target === el) {
      e.preventDefault();
      manage(p);
      input("ptitle").select();
    }
  });
}
let refreshInspector = () => {};
function chromeUI() {
  refreshInspector();
  const l = ws.layout,
    active = ws.active;
  const table = !!l.tabletop;
  $("workspace").classList.toggle("playing", table);
  $("newroot").hidden = !ws.referee;
  for (const id of ["new", "plusPage"])
    $(id).hidden = !ws.referee && (table || !ws.personalParent(ws.activePC));
  $("dice").hidden = ws.preview || document.body.dataset.role === "spectator";
  const filter = $("treeFilter") as HTMLSelectElement;
  filter.value =
    l.navigationFilter?.[ws.scope ?? "local"] ?? (table ? "scenes" : "all");
  filter.onchange = () => setFilter(filter.value);
  const onlyScenes = filter.value === "scenes";
  $("treeLabel").textContent = onlyScenes ? "Scenes" : "Workspace";
  $("treeLabel").parentElement!.hidden = filter.value === "libraries";
  $("new").lastChild!.textContent = table ? "New scene" : "New page";
  $("newroot").title = table ? "New top-level scene" : "New top-level page";
  $("plusPage").title = table ? "Add scene" : "Add page";
  const visible = new Set<string>();
  if (onlyScenes)
    for (const p of scenes()) {
      for (
        let node: Page | undefined = p;
        node && !visible.has(node.id);
        node = ws.pages.get(node.parentId ?? "")
      )
        visible.add(node.id);
    }
  for (const b of $("perspective").querySelectorAll("button"))
    b.setAttribute("aria-pressed", String((b.id === "playMode") === table));
  $("perspective").hidden = !ws.tabletopEnabled;
  $("pinPage").hidden = !!active.boardOnly;
  updateChat();
  $("pageHeading").textContent = active.title + " · " + mode(active);
  document.title = active.title + " · Gummer";
  $("theme").innerHTML = l.light
    ? '<i data-lucide="moon"></i>'
    : '<i data-lucide="sun"></i>';
  input("next").disabled = !forward.some((id) => ws.pages.has(id));
  input("prev").disabled = !back.some((id) => ws.pages.has(id));
  for (const id of ["tree", "tabs", "crumbs", "modes"]) $(id).replaceChildren();
  const entries = ws.list.filter((p) =>
    onlyScenes ? visible.has(p.id) : !p.boardOnly || table,
  );
  function tree(parent: string | null, depth = 0) {
    for (const p of entries.filter((item) => item.parentId === parent)) {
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
      if (!entries.some((c) => c.parentId === p.id))
        arrow.style.visibility = "hidden";
      const link = button(
        row,
        p.title,
        definition(p).icon,
        () => (onlyScenes && !p.boardId ? arrow.click() : open(p)),
        p.title,
      );
      bindPage(link, p);
      if (p === active) link.setAttribute("aria-current", "page");
      button(row, "Page actions for " + p.title, "ellipsis", (e) =>
        contextMenu(e, pageActions(p)),
      );
      if (ws.referee || (!table && ws.personalParent(p.id)))
        button(
          row,
          (table ? "New scene in " : "Add subpage ") + p.title,
          "plus",
          () => create(p.id),
        );
      row.oncontextmenu = (e) => contextMenu(e, pageActions(p));
      $("tree").append(row);
      if (!closed) tree(p.id, depth + 1);
    }
  }
  if (filter.value !== "libraries") tree(null);
  let firstLibrary = true;
  for (const collection of collections.values()) {
    if (!ws.enabled(collection.packageId)) continue;
    if (firstLibrary) {
      const label = document.createElement("div");
      label.className = "sectionlabel";
      label.textContent = "Libraries";
      $("tree").append(label);
      firstLibrary = false;
    }
    const nav = document.createElement("details");
    nav.className = "packageTree";
    const summary = document.createElement("summary");
    summary.textContent = collection.title;
    nav.append(summary);
    nav.open = !!l.libraries?.includes(collection.packageId);
    nav.ontoggle = () => {
      const ids = new Set(l.libraries);
      if (nav.open === ids.has(collection.packageId)) return;
      if (nav.open) ids.add(collection.packageId);
      else ids.delete(collection.packageId);
      l.libraries = [...ids];
      ws.commit();
    };
    for (const db of collection.groups)
      button(
        nav,
        db.title,
        "database",
        () => {
          const shell = document.querySelector("#content.full .tabletop");
          if (table && shell)
            shell.dispatchEvent(
              new CustomEvent("library-group", {
                detail: { packageId: collection.packageId, group: db.title },
              }),
            );
          else if (!table && db.load) libraryDatabase(db.load());
          else db.open(ws, revealEntity);
        },
        db.title + " · " + db.count,
      );
    $("tree").append(nav);
  }
  for (const id of table ? [] : l.tabs) {
    const p = ws.pages.get(id);
    if (!p) continue;
    if (p.boardOnly || ws.owner(p.id)) continue;
    const tab = document.createElement("div");
    tab.className = "tab" + (p === active ? " selected" : "");
    const link = button(
      tab,
      p.title,
      definition(p).icon,
      () => open(p),
      p.title,
    );
    bindPage(link, p);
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
    bindPage(
      button($("crumbs"), p.title, "", () => open(p), p.title),
      p,
    );
  }
  if (!table && active.boardId && ws.tabletopEnabled)
    button(
      $("modes"),
      "Open this scene in Tabletop",
      "map",
      () => open(active, "board"),
      "Open scene",
    );
  if (!table && active.database && !grantCollection(active))
    for (const v of ["document", "database"] as const) {
      const label = v === "database" ? "Database" : "Document";
      const toggle = button(
        $("modes"),
        label,
        v === "database" ? "database" : "file-text",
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
function openReference(entry: Entry) {
  const group = collections
    .get(entry.packageId)
    ?.groups.find((g) => g.title === entry.group);
  if (!ws.layout.tabletop && group?.load) libraryDatabase(group.load(), entry);
  else entry.open(ws, revealEntity);
}
function libraryDatabase(
  { source, db, entries }: LibraryDatabase,
  initial?: Entry,
) {
  dispose();
  $("sub").hidden = true;
  const pane = $("content");
  pane.replaceChildren();
  pane.scrollTop = 0;
  pane.classList.remove("full");
  const article = document.createElement("article");
  article.className = "databasePage";
  pane.append(article);
  const title = document.createElement("h2");
  title.textContent = db.title;
  const host = document.createElement("div");
  const crumbs = document.createElement("div");
  crumbs.role = "navigation";
  crumbs.className = "libraryCrumbs";
  crumbs.ariaLabel = "Library navigation";
  button(
    crumbs,
    "Return to " + ws.active.title,
    "arrow-left",
    render,
    ws.active.title,
  );
  const titleLink = button(
    crumbs,
    "Back to database",
    "database",
    () => back(),
    db.title,
  );
  titleLink.hidden = true;
  article.append(crumbs, title, host);
  let closeDoc = () => {};
  const back = () => {
    closeDoc();
    closeDoc = () => {};
    host.hidden = false;
    title.hidden = false;
    titleLink.hidden = true;
    detail.replaceChildren();
    pane.scrollTop = previous;
  };
  let previous = 0;
  const detail = document.createElement("div");
  article.append(detail);
  function readPage(p: Page) {
    previous = pane.scrollTop;
    host.hidden = true;
    title.hidden = true;
    titleLink.hidden = false;
    const heading = document.createElement("h2");
    heading.textContent = p.title;
    heading.className = "ruleTitle";
    const tools = document.createElement("div");
    tools.className = "ruleTools";
    detail.append(heading, tools);
    const entry = entries.get(p.id)!;
    button(
      tools,
      "Add to Notecards",
      "pin",
      () => requestCard(entry.id),
      "Add to Notecards",
    );
    if (placeable(ws, p.typeId))
      button(
        tools,
        "Place on board",
        "map",
        () => beginPlacement(entry.id),
        "Place on board",
      );
    button(
      tools,
      "Open actions",
      "ellipsis",
      () => entry.open(ws, revealEntity),
      "Actions",
    );
    const body = document.createElement("div");
    tools.append(body);
    details(body, source, p, () => {});
    const doc = document.createElement("div");
    detail.className = "readOnly typedDocument";
    doc.id = "editor";
    detail.append(doc);
    closeDoc = editDocument(
      doc,
      source,
      p,
      () => {},
      () => {},
    );
    pane.scrollTop = 0;
    icons();
  }
  const closeDb = collection(
    host,
    source,
    db,
    readPage,
    false,
    undefined,
    (p) => entries.get(p.id)?.id,
  );
  if (initial) {
    const id = [...entries].find(([, entry]) => entry.id === initial.id)?.[0];
    if (id) readPage(source.pages.get(id)!);
  }
  dispose = () => {
    closeDoc();
    closeDb();
  };
  icons();
}
function notebookTools(panels: ReturnType<typeof boardPanels>) {
  const toolButton = (host: HTMLElement, label: string, run: () => void) =>
    button(host, label, "", run, label);
  const browser = document.createElement("div");
  browser.className = "browse";
  const query = document.createElement("input");
  query.type = "search";
  query.placeholder = "Find an entity…";
  query.ariaLabel = "Find an entity";
  const records = document.createElement("div");
  records.className = "entityList";
  const filter = document.createElement("select");
  filter.ariaLabel = "Entity type";
  filter.add(new Option("All entities", ""));
  const pages = ws.list.filter((p) => sheetFor(ws, p.typeId));
  for (const id of new Set([
    ...creationTypes(ws).map(([id]) => id),
    ...pages.map((p) => p.typeId),
  ])) {
    const spec = sheetFor(ws, id);
    if (spec) filter.add(new Option(spec.group, id));
  }
  browser.append(filter, query, records);
  function fill() {
    records.replaceChildren();
    const match = searchIndex(query.value, ws);
    for (const p of pages.filter(
      (p) =>
        (!filter.value || p.typeId === filter.value) && match(p.title) >= 0,
    )) {
      const b = toolButton(records, p.title, () => revealEntity(p));
      bindPage(b, p);
    }
    for (const ref of lookup(ws, query.value, filter.value, 50))
      toolButton(records, ref.title + " · " + ref.group, () =>
        openReference(ref),
      );
  }
  query.oninput = filter.onchange = fill;
  panels.add({
    id: "entities",
    title: "Entity Browser",
    scope: "campaign",
    content: browser,
    onOpen: () => {
      fill();
      query.focus();
    },
  });
  if (browser.offsetParent) fill();
  const roster = document.createElement("div");
  roster.className = "entityList";
  panels.add({
    id: "scene",
    title: "Scene Contents",
    scope: "view",
    content: roster,
  });
  const available = scenes().filter((p) => ws.boards.has(p.boardId!));
  const scene =
    available.find((p) => p.id === ws.layout.other?.active) ??
    available.find((p) => ws.events.some((e) => e.board === p.boardId)) ??
    available.find((p) => p === ws.active) ??
    available[0];
  if (!scene) {
    const empty = document.createElement("p");
    empty.textContent = roster.textContent =
      "Open a scene to see its tokens and encounters.";
    panels.add({
      id: "combat",
      title: "Combat",
      scope: "view",
      content: empty,
    });
    return;
  }
  const board = new Board(ws.boards.get(scene.boardId!)!);
  const go = () => open(scene, "board");
  const sheet = (t: Token) => {
    const p = ws.pages.get(t.instance?.id ?? t.target?.objectId ?? "");
    if (p && sheetFor(ws, p.typeId)) revealEntity(p);
    else notify(t.name + " has no accessible character sheet.");
  };
  function draw() {
    const data = ws.boards.get(scene.boardId!);
    if (!data) return;
    board.data = data;
    roster.replaceChildren();
    toolButton(roster, "Open scene · " + scene.title, go);
    for (const t of data.tokens)
      if (ws.referee || !t.hidden) toolButton(roster, t.name, () => sheet(t));
    turns.draw();
  }
  const turns = tracker(panels, ws, board, undefined, go, notify, draw, {
    title: scene.title,
    open: go,
    sheet,
  });
  const cleanup = panels.onDispose;
  const update = () => {
    if (ws.boards.get(scene.boardId!) !== board.data) draw();
  };
  window.addEventListener("workspace-board-data", update);
  panels.onDispose = () => {
    window.removeEventListener("workspace-board-data", update);
    turns.dispose();
    cleanup?.();
  };
  draw();
}
function render() {
  refreshInspector = () => {};
  hidePreview();
  dismiss();
  workspacePanels?.dispose();
  $("sub").hidden = false;
  if (shown) scroll.set(shown, $("content").scrollTop);
  dispose();
  dispose = () => {};
  const pane = $("content"),
    p = ws.active;
  shown = ws.layout.tabletop ? "" : p.id + ":" + mode(p);
  pane.replaceChildren();
  pane.scrollTop = 0;
  chromeUI();
  pane.classList.toggle("full", mode(p) === "board");
  if (mode(p) !== "board" || !p.boardId) {
    const inspector = document.createElement("div");
    inspector.className = "inspector pageInspector";
    refreshInspector = () => {
      if (ws.active !== p || inspector.contains(document.activeElement)) return;
      inspector.replaceChildren();
      const identity = document.createElement("strong");
      identity.append(face(ws, { page: p }), definition(p).label);
      inspector.append(identity);
      const name = propertyField(inspector, "Title", p.title, (value) => {
        if (!ws.editable(p) || ws.active !== p) return;
        name.value = p.title = value.trim() || p.title;
        const title = input("pageTitle");
        if (title) title.value = p.title;
        ws.commit(p);
        chromeUI();
      });
      name.maxLength = 60;
      name.readOnly = !ws.editable(p);
      if (p.id !== ws.scope && !p.boardOnly && !ws.owner(p.id)) {
        const home = document.createElement("div");
        home.className = "propertyField";
        const parent = ws.pages.get(p.parentId ?? "")?.title ?? "Workspace";
        home.append("Inside");
        if (ws.referee) button(home, "Move to…", "", () => moveTo(p), parent);
        else home.append(parent);
        inspector.append(home);
      }
      propertyRows(inspector, ws, p, follow, refreshInspector);
    };
    refreshInspector();
    const panels = boardPanels($("desk"), ws, [
      {
        id: "inspector",
        title: "Inspector",
        scope: "context",
        content: inspector,
      },
    ]);
    mountCards(ws, follow, revealEntity, openReference);
    notebookTools(panels);
    icons();
  }
  if (ws.layout.tabletop && !p.boardId) {
    const blank = document.createElement("article");
    pane.append(blank);
    if (!ws.referee) {
      blank.textContent =
        "Your GM can place your character on a scene to open the board.";
      return;
    }
    blank.innerHTML =
      "<h2>Your first scene</h2><p>Start with a blank grid, then add a map or tokens.</p>";
    button(
      blank,
      "Create scene",
      "",
      () => create(null),
      "Create scene",
    ).className = "accent";
    return;
  }
  if (shown) {
    const key = shown;
    requestAnimationFrame(() => {
      if (shown === key) pane.scrollTop = scroll.get(key) ?? 0;
    });
  }
  if (mode(p) === "board") {
    dispose = mountBoard(pane, ws, p, open, false);
    mountCards(ws, follow, revealEntity, openReference);
    icons();
    return;
  }
  const article = document.createElement("article");
  pane.append(article);
  const kind = definition(p);
  article.innerHTML =
    '<div class="kind"><i></i></div><input id="pageTitle" maxlength="60" aria-label="Document title"><div id="editor"></div>';
  article.classList.toggle("readOnly", !ws.editable(p));
  article.querySelector("i")!.dataset.lucide = kind.icon;
  article.querySelector(".kind")!.append(kind.label);
  const owner = ws.owner(p.id);
  if (owner) {
    const origin = owner.instance.origin ?? "";
    const source = ws.pages.get(origin) ?? entry(ws, origin);
    article
      .querySelector(".kind")!
      .append(" · ⓘ Instance" + (source ? " of " + source.title : "") + " · ");
    button(
      article.querySelector<HTMLElement>(".kind")!,
      owner.root.title,
      "",
      () => open(owner.root, "document"),
      owner.root.title,
    );
  }
  const title = input("pageTitle");
  title.readOnly = !ws.editable(p);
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
  let stopScene: (() => void) | undefined;
  if (p.boardId && ws.tabletopEnabled) {
    const objects = document.createElement("div");
    extra.after(objects);
    stopScene = sceneObjectsUI(objects, ws, p, follow);
  }
  if (mode(p) === "database") {
    article.classList.add("databasePage");
    collection(extra, ws, p, follow);
    return;
  }
  let refreshTags = () => {};
  let host = extra;
  if (kind.sheet?.document) {
    article.classList.add("typedDocument");
    const panel = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Properties";
    host = document.createElement("div");
    panel.append(summary, host);
    extra.append(panel);
    abilityPanel(extra, ws, p);
    const tags = document.createElement("div");
    tags.className = "pageTags";
    refreshTags = () => {
      tags.replaceChildren();
      if (p.database && kind.composition && ws.enabled(kind.packageId ?? "")) {
        const stats = kind.composition.calculations(readSheet(ws, p));
        for (const [name, stat] of Object.entries(stats ?? {})) {
          if (!["AC", "Level", "Proficiency", "Known weight"].includes(name))
            continue;
          const detail = document.createElement("details"),
            summary = document.createElement("summary");
          summary.textContent = name + " " + stat.value;
          detail.append(summary);
          for (const c of stat.contributions) {
            const line = document.createElement("div");
            const source = ws.pages.get(c.source ?? ""),
              ref = entry(ws, c.source ?? "");
            const label = c.label + " " + c.value;
            if (source || ref) {
              const b = document.createElement("button");
              b.textContent = label;
              b.onclick = () => (source ? follow(source) : openReference(ref!));
              line.append(b);
            } else line.textContent = label;
            detail.append(line);
          }
          for (const warning of stat.warnings ?? []) {
            const line = document.createElement("p");
            line.textContent = warning;
            detail.append(line);
          }
          tags.append(detail);
        }
      }
      for (const f of ws.schema.fields)
        if (
          ["tags", "select"].includes(f.kind) &&
          String(p.properties[f.id] ?? "")
        ) {
          const tag = document.createElement("span");
          tag.textContent = f.name + " · " + String(p.properties[f.id]);
          tags.append(tag);
        }
    };
    refreshTags();
    extra.prepend(tags);
  }
  if (!owner && placeable(ws, p.typeId))
    button(
      extra,
      "Place on board",
      "map",
      () => beginPlacement(p.id),
      "Place on board",
    ).className = "folioOpen placeAction";
  if (hasActions(ws, p))
    button(
      extra,
      "Actions",
      "play",
      () => sheetActions(ws, p),
      "Actions",
    ).className = "folioOpen playAction";
  if (sheetFor(ws, p.typeId) && ws.enabled(kind.packageId ?? "")) {
    const trigger = document.createElement("button");
    trigger.className = "folioOpen";
    trigger.textContent = "Open sheet";
    trigger.onclick = () => revealEntity(p);
    extra.prepend(trigger);
  }
  const refreshDetails = () => details(host, ws, p, follow);
  refreshDetails();
  try {
    const closeEditor = editDocument($("editor"), ws, p, open, (q) =>
      open(q, "board"),
    );
    window.addEventListener("property-update", refreshDetails);
    window.addEventListener("property-update", refreshTags);
    if (kind.composition) window.addEventListener("art-change", refreshTags);
    dispose = () => {
      window.removeEventListener("property-update", refreshDetails);
      window.removeEventListener("property-update", refreshTags);
      window.removeEventListener("art-change", refreshTags);
      stopScene?.();
      closeEditor();
    };
  } catch (e) {
    console.error(e);
    $("editor").textContent =
      "This document could not be opened. Its saved content has been preserved.";
  }
}
async function start() {
  window.addEventListener("feedback", (e) => notify((e as CustomEvent).detail));
  document.addEventListener(
    "pointerdown",
    () => document.body.classList.add("pointerFocus"),
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab") document.body.classList.remove("pointerFocus");
    },
    true,
  );
  const hosted =
    location.protocol !== "file:" && !location.search.includes("offline=1");
  if (hosted && !new URLSearchParams(location.search).get("campaign")) {
    ws.layout.theme = localStorage.getItem("gummer.theme") ?? undefined;
    appearance(ws);
    brand();
    return lobby();
  }
  try {
    await indexLibrary();
  } catch {
    notify("Package library unavailable");
  }
  let delay = 0;
  ws.status = (text) => {
    clearTimeout(delay);
    const dot = $("saved");
    const show = () => {
      dot.dataset.state =
        ws.failed || /fail|stopped|disconnect|interrupted/i.test(text)
          ? "error"
          : /saving/i.test(text)
            ? "saving"
            : /saved/i.test(text)
              ? "saved"
              : "waiting";
      dot.ariaLabel = dot.dataset.message = ws.failed
        ? "Save stopped · options"
        : text;
      dot.textContent = "";
    };
    if (!ws.failed && /saving/i.test(text))
      delay = window.setTimeout(show, 260);
    else show();

    if ($("homeSave")) $("homeSave").hidden = !ws.failed;

    $("saved").classList.toggle("danger", ws.failed);
  };
  try {
    if (!hosted) await ws.open();
    brand();
    appearance(ws);
    if (/Mac|iPhone|iPad/.test(navigator.platform))
      $("quickOpen").querySelector("kbd")!.textContent = "⌘ P";
  } catch (e) {
    console.error(e);
    document.body.innerHTML =
      '<div class="error"><h2>Workspace could not open</h2><p>Your original data is still in local storage. Check browser storage access and close other Gummer windows before retrying.</p><button class="accent">Retry</button></div>';
    if (e instanceof Error && e.message.startsWith("Unsupported database"))
      document.querySelector(".error p")!.textContent =
        e.message + " Original storage has been preserved.";
    document.querySelector("button")!.onclick = () => location.reload();
    return;
  }
  if (innerWidth < 760) ws.layout.collapsed = true;
  $("pinPage").title = "Add to Notecards";
  setupActions(ws);
  window.addEventListener("action-board", () => switchMode(true));
  updateChat = setupChat(ws);
  if (!hosted)
    ws.layout.tabletop ??=
      !!ws.active.boardId && ws.layout.views[ws.active.id] === "board";
  button(
    $("perspective"),
    "Notebook",
    "book-open",
    () => switchMode(false),
    "Notebook",
  ).id = "noteMode";
  button(
    $("perspective"),
    "Tabletop",
    "map",
    () => switchMode(true),
    "Tabletop",
  ).id = "playMode";
  click("dice", () => diceTray());
  const dice = $("dice");
  dice.title = "Roll dice · Right-click for dice appearance and sound";
  dice.setAttribute("aria-haspopup", "dialog");
  dice.oncontextmenu = diceMenu;
  dice.onkeydown = (event) => {
    if (
      event.key === "ContextMenu" ||
      (event.shiftKey && event.key === "F10")
    ) {
      event.preventDefault();
      event.stopPropagation();
      dice.dispatchEvent(new MouseEvent("contextmenu", { cancelable: true }));
    }
  };
  click("quickOpen", () => palette());
  companion($("summon"));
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
    } else notify($("saved").dataset.message ?? "Connecting…");
  });
  click("prev", () => historyMove(back, forward));
  click("next", () => historyMove(forward, back));
  click("new", () =>
    create(ws.active.database ? ws.active.id : ws.active.parentId),
  );
  click("plusPage", () => create());
  click("newroot", () => create(null));
  $("more").onclick = (e) => contextMenu(e, pageActions(ws.active));

  click("theme", () => chooseTheme(ws));
  click("brand", home);
  window.addEventListener("workspace-help", showShortcuts);
  click("pinPage", () => chooseCard());

  window.addEventListener("scene-picker", scenePicker);
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        !$("home").hidden ||
        document.querySelector(
          "dialog.folio[open],dialog.uiPopup[open],.actionsMenu:popover-open",
        )
      )
        return;
      if (e.key === "Escape") hidePreview();
      if (
        !document.querySelector("dialog[open]") &&
        !(e.target as Element).closest(
          "input,textarea,select,[contenteditable=true]",
        )
      ) {
        if (
          e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          (e.key === "ArrowLeft" || e.key === "ArrowRight")
        ) {
          const direction = e.key === "ArrowLeft" ? "prev" : "next";
          if (!input(direction).disabled) {
            e.preventDefault();
            e.stopPropagation();
            $(direction).click();
          }
          return;
        }
        if (
          (e.ctrlKey || e.metaKey || e.key.startsWith("F")) &&
          e.key !== "F1" &&
          shortcut(e, workspaceCommands())
        ) {
          e.stopPropagation();
          return;
        }
      }
      const quick =
        (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "p";
      if (quick || e.key === "F1") {
        if (dialog.open && !dialog.querySelector("#palette")) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) palette(e.shiftKey || e.key === "F1");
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
  window.addEventListener("follow-reference", (e) => {
    const { page, id } = (e as CustomEvent).detail;
    follow(page, id);
  });
  window.addEventListener("property-update", () => refreshInspector());
  window.addEventListener("page-tree", chromeUI);
  window.addEventListener("layout-reset", () => {
    shown = "";
    render();
  });
  window.addEventListener("refresh-page", render);
  window.addEventListener("beforeunload", (e) => {
    if (ws.unsaved) e.preventDefault();
  });
  if (hosted) {
    joinHosted(ws, open, (full) => {
      if (full) {
        appearance(ws);
        render();
      } else chromeUI();
    });
  } else {
    ws.status("Saved locally");
    home();
  }
}
if (
  import.meta.env.DEV &&
  new URLSearchParams(location.search).has("showcase")
) {
  void import("./showcase").then(({ showcase }) => showcase(ws));
} else start();
