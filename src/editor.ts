import { searchIndex } from "./searchTerms.ts";
import { ask, confirmAction } from "./popup";
import { structured, blankStat } from "./structured";
import {
  pageSource,
  requestCard,
  pageDrag,
  parseReference,
  referenceDrag,
} from "./references";
import {
  contextMenu,
  pickAction,
  copyText,
  reference,
  resolve,
} from "./commands";
import { url } from "./view";
import { campaign } from "./entities";
import { lostBinding, allowCustomization, type Entry } from "./sections";
import { Plugin } from "@tiptap/pm/state";
import { abilityPanel } from "./abilityUI";
import { grantsView, supportsAbilities } from "./packages/abilities";
import { collection } from "./collections";
import {
  Editor,
  type AnyExtension,
  Extension,
  Node as TipNode,
  type JSONContent,
} from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { entry, lookup } from "./library";
import { isType } from "./packages/policy";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  Details,
  DetailsContent,
  DetailsSummary,
} from "@tiptap/extension-details";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import UniqueID from "@tiptap/extension-unique-id";
import { assetId, type Workspace } from "./storage";
import {
  block,
  definition,
  packages,
  uid,
  walk,
  type Page,
  type Doc,
} from "./packages/registry";
import { mountBoard, pick, formats, readImage, notify } from "./tabletop";

// Extension factories run per editor so interactive blocks can capture their workspace.
const factories = new Map<string, () => AnyExtension[]>();
export function registerEditorExtensions(
  packageId: string,
  factory: () => AnyExtension[],
) {
  if (!packages.has(packageId))
    throw Error("Register the package manifest first");
  factories.set(packageId, factory);
}
const known = () => [...packages.values()].flatMap((p) => p.blocks);
const meta = Extension.create({
  name: "metadata",
  addGlobalAttributes() {
    return [
      {
        types: known(),
        attributes: {
          title: { default: null, rendered: false },
          tableId: { default: null, rendered: false },
          semanticKey: { default: null, rendered: false },
        },
      },
    ];
  },
});
const gmSection = TipNode.create({
  name: "gmSection",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,
  renderHTML: () => ["section", { "data-gm": "true" }, 0],
  parseHTML: () => [{ tag: "section[data-gm]" }],
});
const callout = TipNode.create({
  name: "callout",
  group: "block",
  content: "block+",
  parseHTML: () => [{ tag: "div[data-callout]" }],
  renderHTML: () => ["div", { "data-callout": "true" }, 0],
});
const picture = Image.extend({
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("div");
      dom.className = "documentImage";
      dom.contentEditable = "false";
      dom.dataset.id = node.attrs.id;
      const alt = node.attrs.alt || "image";
      const button = document.createElement("button");
      button.type = "button";
      if (node.attrs.src) {
        const img = document.createElement("img");
        img.src = url(node.attrs.src);
        img.alt = alt;
        button.append(img);
      }
      const text = document.createElement("span");
      text.textContent = node.attrs.src ? "Replace image" : "＋ Add " + alt;
      button.append(text);
      button.ariaLabel = text.textContent;
      const change = (src: string) => {
        if (editor.isDestroyed || !editor.isEditable || !dom.isConnected)
          return;
        const pos = getPos();
        if (pos != null && editor.state.doc.nodeAt(pos) === node)
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              src,
            }),
          );
      };
      if (!editor.isEditable) {
        if (node.attrs.src) dom.append(button.querySelector("img")!);
        return { dom };
      }
      button.onclick = () =>
        pick(formats, async (file) => change(assetId(await readImage(file))));
      dom.append(button);
      if (node.attrs.src) {
        const more = document.createElement("button");
        more.type = "button";
        more.textContent = "⋯";
        more.ariaLabel = "Image actions";
        more.onclick = dom.oncontextmenu = (e) =>
          contextMenu(e, [
            {
              id: "image.replace",
              label: "Replace image",
              run: () => button.click(),
            },
            {
              id: "image.clear",
              label: "Clear image",
              destructive: true,
              run: () => change(""),
            },
          ]);
        dom.append(more);
      }
      return { dom, stopEvent: () => true, ignoreMutation: () => true };
    };
  },
});
const unknown = TipNode.create({
  name: "unknownBlock",
  group: "block",
  atom: true,
  addAttributes: () => ({ original: { default: null, rendered: false } }),
  renderHTML: () => [
    "div",
    { class: "unavailable" },
    "Unavailable block · original data retained",
  ],
});
function decode(doc: Doc) {
  const copy = structuredClone(doc);
  walk(copy, (n) => {
    if (
      n.type &&
      !["doc", "text", "hardBreak"].includes(n.type) &&
      !known().includes(n.type)
    ) {
      const original = { ...n };
      delete n.content;
      n.type = "unknownBlock";
      n.attrs = { id: original.attrs?.id ?? uid(), original };
    }
  });
  return copy;
}
function encode(doc: Doc) {
  walk(doc, (n) => {
    if (n.type === "unknownBlock" && n.attrs?.original)
      Object.assign(n, n.attrs.original);
    else if (n.attrs && n.type && !n.attrs.title) n.attrs.title = n.type;
  });
  return doc;
}
type Choice = { name: string; icon: string; run: () => void };
function floating(kind: string) {
  const el = document.createElement("div");
  el.className = kind;
  el.hidden = true;
  document.body.append(el);
  return el;
}
function place(el: HTMLElement, x: number, y: number) {
  el.hidden = false;
  el.style.left =
    Math.max(6, Math.min(innerWidth - el.offsetWidth - 8, x)) + "px";
  el.style.top =
    Math.max(6, Math.min(innerHeight - el.offsetHeight - 8, y)) + "px";
}
export function editDocument(
  root: HTMLElement,
  ws: Workspace,
  page: Page,
  open: (p: Page) => void,
  showBoard: (p: Page) => void,
) {
  const menu = floating("slash"),
    bar = floating("bubble"),
    handle = floating("grip");
  const inventory = TipNode.create({
    name: "inventory",
    group: "block",
    atom: true,
    addAttributes: () => ({ rows: { default: [], rendered: false } }),
    renderHTML: () => ["div", { "data-inventory": "" }, "Inventory"],
    addNodeView:
      () =>
      ({ node, editor, getPos }) => {
        const dom = document.createElement("div");
        dom.contentEditable = "false";
        dom.className = "inventoryDB";
        dom.dataset.id = node.attrs.id;
        const rows: Entry[] = structuredClone(node.attrs.rows);
        const commit = () => {
          const pos = getPos();
          if (pos != null)
            editor.view.dispatch(
              editor.state.tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                rows,
              }),
            );
        };
        const grid = document.createElement("table");
        dom.append(grid);
        const header = grid.createTHead().insertRow();
        for (const text of ["Item", "Quantity", "Equipped", ""]) {
          const th = document.createElement("th");
          th.textContent = text;
          header.append(th);
        }
        const body = grid.createTBody();
        for (const row of rows) {
          const line = body.insertRow(),
            item = ws.pages.get(row.id);
          const title = document.createElement("button");
          title.type = "button";
          title.textContent = item?.title ?? "Missing item";
          title.onclick = () => item && open(item);
          line.insertCell().append(title);
          const count = document.createElement("input");
          count.type = "number";
          count.min = "1";
          count.value = String(row.quantity);
          count.ariaLabel = "Quantity";
          count.onchange = () => {
            if (count.value && count.reportValidity()) {
              row.quantity = count.valueAsNumber;
              commit();
            } else count.value = String(row.quantity);
          };
          line.insertCell().append(count);
          const worn = document.createElement("input");
          worn.type = "checkbox";
          worn.checked = row.equipped;
          worn.ariaLabel = "Equipped";
          worn.onchange = () => {
            row.equipped = worn.checked;
            commit();
          };
          line.insertCell().append(worn);
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "×";
          remove.title = "Remove item";
          remove.onclick = () => {
            rows.splice(rows.indexOf(row), 1);
            commit();
          };
          line.insertCell().append(remove);
        }
        if (ws.editable(page)) {
          const add = document.createElement("button");
          add.textContent = "＋ Add item…";
          add.type = "button";
          add.onclick = () =>
            pickAction(
              "Add item",
              ws.list
                .filter(
                  (p) =>
                    isType(p.typeId, "core.item") &&
                    (!campaign(ws, p) ||
                      campaign(ws, p) === campaign(ws, page)),
                )
                .map((p) => ({
                  id: "inventory.add." + p.id,
                  label: p.title,
                  hint: ws.pages.get(p.parentId ?? "")?.title,
                  run: () => {
                    if (
                      !dom.isConnected ||
                      !ws.editable(page) ||
                      ws.pages.get(p.id) !== p
                    )
                      return;
                    const row = rows.find((r) => r.id === p.id);
                    if (row) row.quantity++;
                    else rows.push({ id: p.id, quantity: 1, equipped: false });
                    commit();
                  },
                })),
            );
          dom.append(add);
        } else {
          for (const field of dom.querySelectorAll<
            HTMLInputElement | HTMLButtonElement
          >("input, td:last-child button"))
            field.disabled = true;
        }
        return { dom, stopEvent: () => true, ignoreMutation: () => true };
      },
  });
  const database = TipNode.create({
    name: "databaseView",
    group: "block",
    atom: true,
    addAttributes: () => ({
      objectId: { default: "" },
      viewId: { default: null },
    }),
    renderHTML: ({ node }) => [
      "div",
      { "data-db": node.attrs.objectId, "data-view": node.attrs.viewId },
      "Database",
    ],
    parseHTML: () => [
      {
        tag: "div[data-db]",
        getAttrs: (el) => ({
          objectId: el.getAttribute("data-db"),
          viewId: el.getAttribute("data-view"),
        }),
      },
    ],
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement("div");
        dom.dataset.id = node.attrs.id;
        dom.contentEditable = "false";
        const db = ws.pages.get(node.attrs.objectId);
        let dispose: (() => void) | undefined;
        if (node.attrs.viewId === grantsView && node.attrs.objectId === page.id)
          abilityPanel(dom, ws, page);
        else if (db?.database)
          dispose = collection(dom, ws, db, open, true, node.attrs.viewId);
        else dom.textContent = "Database unavailable";
        return {
          dom,
          stopEvent: () => true,
          ignoreMutation: () => true,
          destroy: () => dispose?.(),
        };
      };
    },
  });
  const embedded = TipNode.create({
    name: "board",
    atom: true,
    group: "block",
    selectable: true,
    addAttributes: () => ({ boardId: { default: "" } }),
    renderHTML: ({ node }) => [
      "div",
      { "data-board": node.attrs.boardId },
      "Board",
    ],
    parseHTML: () => [
      {
        tag: "div[data-board]",
        getAttrs: (el) => ({ boardId: el.getAttribute("data-board") }),
      },
    ],
    addNodeView() {
      return ({ node }) => {
        const host = document.createElement("div");
        host.className = "embed";
        host.dataset.id = node.attrs.id;
        host.contentEditable = "false";
        const owner = ws.list.find((p) => p.boardId === node.attrs.boardId);
        if (!ws.tabletopEnabled) {
          host.textContent =
            "Enable Tabletop in campaign settings to view this scene.";
          return { dom: host };
        }
        if (!owner) {
          host.textContent = "Board unavailable";
          return { dom: host };
        }
        const expand = document.createElement("button");
        expand.className = "expand";
        expand.textContent = "Open board ↗";
        expand.onclick = () => showBoard(owner);
        host.append(expand);
        let dispose: (() => void) | undefined;
        const frame = requestAnimationFrame(() => {
          if (host.isConnected)
            dispose = mountBoard(host, ws, owner, open, true);
        });
        return {
          dom: host,
          stopEvent: () => true,
          ignoreMutation: () => true,
          destroy() {
            cancelAnimationFrame(frame);
            dispose?.();
          },
        };
      };
    },
  });
  const link = TipNode.create({
    name: "pageLink",
    group: "inline",
    inline: true,
    atom: true,
    addAttributes: () => ({
      objectId: { default: "" },
      blockId: { default: null },
    }),
    renderHTML: ({ node }) => [
      "span",
      { "data-page": node.attrs.objectId, "data-block": node.attrs.blockId },
      ws.pages.get(node.attrs.objectId)?.title ?? "Missing page",
    ],
    parseHTML: () => [
      {
        tag: "span[data-page]",
        getAttrs: (el) => ({
          objectId: el.getAttribute("data-page"),
          blockId: el.getAttribute("data-block"),
        }),
      },
    ],
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement("button");
        dom.className = "mention";
        dom.contentEditable = "false";
        const p = ws.pages.get(node.attrs.objectId);
        const ref = entry(ws, node.attrs.objectId);
        dom.textContent = p
          ? "↗ " + p.title
          : ref
            ? "↗ " + ref.title
            : "Missing page";
        if (ref) dom.title = ref.group + " · Package reference";
        if (p) {
          pageSource(dom, ws, p, node.attrs.blockId);
          dom.oncontextmenu = (e) =>
            contextMenu(e, [
              {
                id: "reference.open",
                label: "Open original",
                run: () => dom.click(),
              },
              {
                id: "reference.card",
                label: "Add to Notecards",
                visible: () => !p.boardOnly,
                run: () => {
                  const heading = ws.docs
                    .get(p.id)
                    ?.content?.find(
                      (n) =>
                        n.type === "heading" &&
                        n.attrs?.id &&
                        n.attrs.id === node.attrs.blockId,
                    );
                  requestCard(p.id, undefined, heading?.attrs?.id);
                },
              },
              {
                id: "reference.copy",
                label: "Copy reference",
                run: () => copyText(reference(p, node.attrs.blockId)),
              },
            ]);
        } else if (ref) {
          referenceDrag(dom, ref.id);
          dom.oncontextmenu = (e) =>
            contextMenu(e, [
              {
                id: "reference.open",
                label: "Open original",
                run: () => dom.click(),
              },
              {
                id: "reference.card",
                label: "Add to Notecards",
                run: () => requestCard(ref.id),
              },
            ]);
        }
        dom.onclick = () => {
          if (p && node.attrs.blockId)
            window.dispatchEvent(
              new CustomEvent("follow-reference", {
                detail: { page: p, id: node.attrs.blockId },
              }),
            );
          else if (p) open(p);
          else ref?.open(ws, open);
        };
        return { dom, stopEvent: () => true };
      };
    },
  });
  let choices: Choice[] = [],
    cursor = 0,
    start = 0,
    rangeEnd = 0;
  let ed: Editor;
  function close() {
    menu.hidden = true;
    bar.hidden = true;
  }
  function insertImage(file: File) {
    readImage(file)
      .then((data) => {
        if (!ed.isDestroyed)
          ed.chain()
            .focus()
            .setImage({ src: assetId(data), alt: file.name })
            .run();
      })
      .catch(() => notify("Unable to read image"));
  }
  function select(i: number) {
    const choice = choices[i];
    if (!choice) return;
    close();
    ed.chain().focus().deleteRange({ from: start, to: rangeEnd }).run();
    choice.run();
    close();
  }
  const commands = (): Choice[] => {
    const chain = () => ed.chain().focus();
    const list: Choice[] = [];
    const add = (icon: string, name: string, run: () => void) =>
      list.push({ icon, name, run });
    for (const level of [1, 2, 3] as const)
      add("H" + level, "Heading " + level, () =>
        chain().setHeading({ level }).run(),
      );
    add("☑", "Checklist", () => chain().toggleTaskList().run());
    add("•", "Bullet list", () => chain().toggleBulletList().run());
    add("1.", "Numbered list", () => chain().toggleOrderedList().run());
    add("“", "Quote", () => chain().toggleBlockquote().run());
    if (ws.referee)
      add(
        "◆",
        ed.isActive("gmSection") ? "Exit GM Section" : "GM Section",
        () => {
          if (ed.isActive("gmSection")) {
            const pos = ed.state.selection.$from;
            for (let depth = pos.depth; depth > 0; depth--)
              if (pos.node(depth).type.name === "gmSection") {
                chain()
                  .insertContentAt(pos.after(depth), { type: "paragraph" })
                  .run();
                return;
              }
          } else chain().wrapIn("gmSection").run();
        },
      );
    add("!", "Callout", () => chain().toggleWrap("callout").run());
    add("▸", "Toggle section", () => chain().setDetails().run());
    add("—", "Divider", () => chain().setHorizontalRule().run());
    add("{}", "Code block", () => chain().toggleCodeBlock().run());
    add("▦", "Table", () =>
      chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    );
    add("▧", "Image", () => pick(formats, async (f) => insertImage(f)));
    add("↗", "Page link", () => {
      chain().insertContent("@").run();
      queueMicrotask(popup);
    });
    const embedDB = (p: Page, viewId?: string) =>
      chain()
        .insertContent(block("databaseView", "", { objectId: p.id, viewId }))
        .run();
    if (supportsAbilities(page) && ws.enabled("five.revised"))
      add("▦", "Grants · Show this page’s abilities", () =>
        embedDB(page, grantsView),
      );
    add("▦", "Statistics", () =>
      chain()
        .insertContent(
          block("statistics", "", { rows: [blankStat()], sources: [] }),
        )
        .run(),
    );
    add("▦", "Table of contents", () =>
      chain().insertContent(block("contentsList")).run(),
    );
    add("▦", "Subpages", () => chain().insertContent(block("subpages")).run());
    if (ws.referee || ws.personalParent(page.id))
      for (const contextual of [false, true]) {
        add(
          "▦",
          contextual
            ? "Collection · Bring together pages from anywhere"
            : "Database · Organize a group of pages",
          () => {
            const db = ws.create(
              "core.database",
              contextual ? "New collection" : "New database",
              page.id,
            );
            db.database!.explicitOnly = contextual;
            ws.commit(db);
            embedDB(db);
            window.dispatchEvent(new Event("page-tree"));
          },
        );
      }
    for (const p of ws.list)
      if (p.database)
        for (const v of p.database.views)
          add("▦", "Database view · " + p.title + " · " + v.name, () =>
            embedDB(p, v.id),
          );
    if (!ws.tabletopEnabled || !ws.referee) return list;
    add("▤", "Board", () => {
      const p = page.boardId
        ? page
        : ws.create("table.scene", "New scene", page.id);
      ws.commit();
      chain()
        .insertContent(block("board", "", { boardId: p.boardId }))
        .run();
      window.dispatchEvent(new Event("page-tree"));
    });
    for (const p of ws.list)
      if (p.boardId)
        add("↗", "Embed " + p.title, () =>
          chain()
            .insertContent(block("board", "", { boardId: p.boardId }))
            .run(),
        );
    return list;
  };
  function popup() {
    if (!ws.editable(page)) return;
    if (!ed || ed.isDestroyed || !ed.isFocused) return;
    const { empty, $from, from } = ed.state.selection;
    close();
    if (!empty) {
      const rect = window.getSelection()?.rangeCount
        ? window.getSelection()!.getRangeAt(0).getBoundingClientRect()
        : null;
      if (rect?.width) place(bar, rect.left, rect.top - 49);
      return;
    }
    if (!$from.parent.isTextblock || $from.parent.type.name === "codeBlock")
      return;
    const match = $from.parent
      .textBetween(0, $from.parentOffset, undefined, " ")
      .match(/(?:^|\s)((?:[/@]|\[\[)[^/@\]]{0,60})$/);
    if (!match) return;
    const part = match[1],
      q = part.slice(part.startsWith("[[") ? 2 : 1).toLowerCase();
    start = from - part.length;
    rangeEnd = from;
    const items =
      part[0] === "/"
        ? commands()
        : ws.list.map((p) => ({
            name: p.title,
            icon: "↗",
            run: () =>
              ed
                .chain()
                .focus()
                .insertContent([
                  { type: "pageLink", attrs: { objectId: p.id } },
                  { type: "text", text: " " },
                ])
                .run(),
          }));
    const matchName = searchIndex(q, ws);
    choices = items.filter((c) => matchName(c.name) >= 0);
    if (part[0] !== "/")
      for (const ref of lookup(ws, q, "", 8)) {
        choices.push({
          name: ref.title + " · " + ref.group,
          icon: "↗",
          run: () =>
            ed
              .chain()
              .focus()
              .insertContent([
                { type: "pageLink", attrs: { objectId: ref.id } },
                { type: "text", text: " " },
              ])
              .run(),
        });
      }
    if (
      part[0] !== "/" &&
      q.trim() &&
      !ws.list.some((p) => p.title.toLowerCase() === q.trim())
    ) {
      const name = part.slice(part[0] === "[" ? 2 : 1).trim();
      choices.push({
        name: "Create “" + name + "”",
        icon: "+",
        run: () => {
          const added = ws.create("core.page", name, page.parentId);
          ed.chain()
            .focus()
            .insertContent([
              { type: "pageLink", attrs: { objectId: added.id } },
              { type: "text", text: " " },
            ])
            .run();
          ws.commit();
          window.dispatchEvent(new Event("page-tree"));
        },
      });
    }
    cursor = 0;
    if (!choices.length) return;
    menu.replaceChildren();
    choices.forEach((item, i) => {
      const b = document.createElement("button");
      const icon = document.createElement("b");
      icon.textContent = item.icon;
      b.append(icon, item.name);
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => select(i);
      menu.append(b);
    });
    menu.children[0].className = "current";
    const at = ed.view.coordsAtPos(from);
    place(menu, at.left, at.bottom + 6);
    menu.scrollTop = 0;
  }
  let unlocking = false;
  ed = new Editor({
    editable: ws.editable(page),
    element: root,
    content: decode(ws.docs.get(page.id)!),
    enableContentCheck: true,
    extensions: [
      Extension.create({
        name: "templateProtection",
        addProseMirrorPlugins() {
          return [
            new Plugin({
              filterTransaction(tr, state) {
                const spec = definition(page).sheet;
                if (!tr.docChanged || page.templateUnlocked || !spec?.document)
                  return true;
                const lost = lostBinding(
                  state.doc.toJSON(),
                  tr.doc.toJSON(),
                  spec,
                );
                if (!lost) return true;
                // ProseMirror filters are synchronous. Reject now and replay the
                // exact edit only while its document and access are still valid.
                if (!unlocking) {
                  unlocking = true;
                  const valid = () =>
                    !ed.isDestroyed &&
                    ws.editable(page) &&
                    ws.pages.get(page.id) === page &&
                    ed.state.doc === state.doc;
                  void allowCustomization(
                    page,
                    lost,
                    confirmAction,
                    valid,
                  ).then((approved) => {
                    unlocking = false;
                    if (!approved || !valid()) return;
                    ed.view.dispatch(tr);
                    ed.view.focus();
                  });
                }
                return false;
              },
            }),
          ];
        },
      }),
      StarterKit.configure({ link: { openOnClick: false } }),
      TableKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Details.configure({
        persist: true,
        HTMLAttributes: { class: "details" },
      }),
      DetailsSummary,
      DetailsContent,
      picture,
      callout,
      gmSection,
      link,
      embedded,
      inventory,
      database,
      ...structured(ws, page, open),
      unknown,
      meta,
      ...[...factories.values()].flatMap((create) => create()),
      UniqueID.configure({ types: known() }),
      Placeholder.configure({
        placeholder: "Write something, or type / for blocks…",
      }),
    ],
    editorProps: {
      attributes: {
        class: "prose",
        role: "group",
        "aria-label": "Page content",
      },
      handleTextInput(view, from, to, text) {
        if (text !== "]" || from !== to) return false;
        const pos = view.state.doc.resolve(from);
        if (pos.parent.type.name === "codeBlock") return false;
        const match = pos.parent
          .textBetween(0, pos.parentOffset, undefined, " ")
          .match(/\[\[([^\[\]]{1,60})\]$/);
        if (!match || !match[1].trim()) return false;
        const name = match[1].trim();
        const existing = ws.list.filter(
          (p) => p.title.toLowerCase() === name.toLowerCase(),
        );
        if (existing.length > 1) {
          notify("More than one match. Choose a page using @.");
          return false;
        }
        const ref = lookup(ws, name).find(
          (e) => e.title.toLowerCase() === name.toLowerCase(),
        );
        const target =
          existing[0] ?? ref ?? ws.create("core.page", name, page.parentId);
        ed.chain()
          .deleteRange({ from: from - match[0].length, to })
          .insertContent({ type: "pageLink", attrs: { objectId: target.id } })
          .run();
        if (!existing.length && !ref)
          window.dispatchEvent(new Event("page-tree"));
        return true;
      },
      handleKeyDown(_, e) {
        if (menu.hidden) return false;
        if (e.key === "Escape") {
          close();
          return true;
        }
        if (e.key === "Enter") {
          select(cursor);
          return true;
        }
        if (["ArrowDown", "ArrowUp"].includes(e.key)) {
          menu.children[cursor].className = "";
          cursor =
            (cursor + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
            choices.length;
          const el = menu.children[cursor];
          el.className = "current";
          el.scrollIntoView({ block: "nearest" });
          return true;
        }
        return false;
      },
      handlePaste(_, e) {
        if (!ws.editable(page)) return false;
        const ref = parseReference(
          ws,
          e.clipboardData?.getData("text/plain") ?? "",
        );
        if (ref)
          return ed.commands.insertContent({ type: "pageLink", attrs: ref });
        const f = e.clipboardData?.files[0];
        if (f) {
          insertImage(f);
          return true;
        }
        return false;
      },
      handleDrop(view, e) {
        if (!ws.editable(page)) return false;
        const id = e.dataTransfer?.getData(pageDrag);
        if (id && (ws.list.some((p) => p.id === id) || entry(ws, id))) {
          const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
          if (at)
            return ed.commands.insertContentAt(at.pos, {
              type: "pageLink",
              attrs: { objectId: id },
            });
        }
        const f = e.dataTransfer?.files[0];
        if (f) {
          insertImage(f);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      if (!ws.editable(page)) return;
      ws.docs.set(page.id, encode(editor.getJSON()));
      ws.commit(page);
      window.dispatchEvent(new Event("art-change"));
      popup();
    },
    onSelectionUpdate: popup,
    onBlur: close,
    onContentError: () => {
      throw Error("Unsupported document schema");
    },
  });
  function action(
    parent: HTMLElement,
    label: string,
    title: string,
    run: () => void,
  ) {
    const b = document.createElement("button");
    b.textContent = label;
    b.title = title;
    b.setAttribute(
      "aria-label",
      label === "H2"
        ? "H2 heading"
        : title.includes(label)
          ? title
          : title + " (" + label + ")",
    );
    const mark = (
      {
        Bold: "bold",
        Italic: "italic",
        Underline: "underline",
        Strikethrough: "strike",
        "Inline code": "code",
        Link: "link",
      } as Record<string, string>
    )[title];
    if (mark) {
      const sync = () =>
        b.setAttribute("aria-pressed", String(ed.isActive(mark)));
      sync();
      ed.on("transaction", sync);
    }
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = run;
    parent.append(b);
  }
  const tools = document.createElement("div");
  tools.className = "format";
  root.before(tools);
  const chain = () => ed.chain().focus();
  for (const parent of [bar, tools]) {
    action(parent, "B", "Bold", () => chain().toggleBold().run());
    action(parent, "I", "Italic", () => chain().toggleItalic().run());
    action(parent, "U", "Underline", () => chain().toggleUnderline().run());
    action(parent, "S", "Strikethrough", () => chain().toggleStrike().run());
    action(parent, "<>", "Inline code", () => chain().toggleCode().run());
    action(parent, "↗", "Link", async () => {
      const href = await ask(
        "Enter URL or clear to remove",
        ed.getAttributes("link").href ?? "https://",
      );
      if (href != null && !ed.isDestroyed && ws.editable(page))
        href
          ? chain().extendMarkRange("link").setLink({ href }).run()
          : chain().unsetLink().run();
    });
  }
  action(tools, "H2", "Heading", () =>
    chain().toggleHeading({ level: 2 }).run(),
  );
  action(tools, "☑", "Checklist", () => chain().toggleTaskList().run());
  action(tools, "• ≡", "Bullets", () => chain().toggleBulletList().run());
  action(tools, "＋", "Insert block", () => {
    chain()
      .insertContent(ed.state.selection.$from.parentOffset ? " /" : "/")
      .run();
    popup();
  });
  action(tools, "↶", "Undo text", () => chain().undo().run());
  action(tools, "↷", "Redo text", () => chain().redo().run());
  const tableTools = document.createElement("div");
  tableTools.className = "tableTools";
  tableTools.hidden = true;
  tools.append(tableTools);
  action(tableTools, "+ Row", "Add row", () => chain().addRowAfter().run());
  action(tableTools, "+ Col", "Add column", () =>
    chain().addColumnAfter().run(),
  );
  action(tableTools, "− Row", "Delete row", () => chain().deleteRow().run());
  action(tableTools, "− Col", "Delete column", () =>
    chain().deleteColumn().run(),
  );
  action(tableTools, "× Table", "Delete table", () =>
    chain().deleteTable().run(),
  );
  ed.on("selectionUpdate", () => {
    tableTools.hidden = !ed.isActive("table");
  });
  // Drag only top-level siblings. One transaction preserves IDs and undo.
  let index = -1,
    dragging = false;
  handle.textContent = "⠿";
  handle.title = "Drag to move · Right-click for block actions";
  handle.tabIndex = 0;
  handle.role = "button";
  handle.ariaLabel = "Block actions";
  function blockMenu(e: MouseEvent, i: number) {
    const { doc } = ed.state;
    const src = doc.maybeChild(i);
    if (!src || !ws.editable(page)) return;
    let pos = 0;
    doc.forEach((_, offset, n) => {
      if (n === i) pos = offset;
    });
    const end = pos + src.nodeSize;
    const valid = () =>
      !ed.isDestroyed && ed.state.doc === doc && ws.editable(page);
    const move = (dir: number) => {
      if (!valid()) return;
      const other = doc.maybeChild(i + dir);
      if (!other) return;
      ed.view.dispatch(
        ed.state.tr.delete(pos, end).insert(pos + dir * other.nodeSize, src),
      );
    };
    contextMenu(
      e,
      resolve(ws, { kind: "block", page, id: src.attrs.id }, [
        {
          id: "block.reference",
          label: "Copy block reference",
          visible: () => !ws.owner(page.id),
          enabled: () => !!src.attrs.id,
          run: () => copyText(reference(page, src.attrs.id)),
        },
        {
          id: "block.create",
          label: "Turn into page",
          visible: () =>
            src.type.name === "paragraph" &&
            !!src.textContent.trim() &&
            (ws.referee || !!ws.personalParent(page.id)),
          run: () => {
            if (!valid()) return;
            const child = ws.create(
              "core.page",
              src.textContent.trim().slice(0, 60),
              page.id,
            );
            ws.docs.set(
              child.id,
              encode({ type: "doc", content: [src.toJSON()] }),
            );
            const paragraph = ed.schema.nodes.paragraph.create(
              { id: uid() },
              ed.schema.nodes.pageLink.create({ objectId: child.id }),
            );
            ed.view.dispatch(ed.state.tr.replaceWith(pos, end, paragraph));
            window.dispatchEvent(new Event("page-tree"));
          },
        },
        {
          id: "block.insert",
          label: "Insert paragraph below",
          run: () => {
            if (valid())
              ed.chain()
                .insertContentAt(end, { type: "paragraph" })
                .focus(end + 1)
                .run();
          },
        },
        {
          id: "block.up",
          label: "Move up",
          enabled: () => i > 0,
          run: () => move(-1),
        },
        {
          id: "block.down",
          label: "Move down",
          enabled: () => i < doc.childCount - 1,
          run: () => move(1),
        },
        {
          id: "block.remove",
          destructive: true,
          label: ["databaseView", "subpages", "contentsList"].includes(
            src.type.name,
          )
            ? "Remove from page"
            : "Delete block",
          run: () => {
            if (valid())
              ed.chain().focus().deleteRange({ from: pos, to: end }).run();
          },
        },
      ]),
    );
  }
  handle.oncontextmenu = (e) => blockMenu(e, index);
  handle.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handle.dispatchEvent(new MouseEvent("contextmenu"));
    }
  };

  handle.style.touchAction = "none";
  const dom = ed.view.dom;
  dom.addEventListener("dragover", (e) => {
    if (ws.editable(page) && e.dataTransfer?.types.includes(pageDrag)) {
      e.preventDefault();
      dom.classList.add("receiving");
    }
  });
  for (const event of ["drop", "dragleave"])
    dom.addEventListener(event, () => dom.classList.remove("receiving"));
  dom.addEventListener("keydown", (e) => {
    if (e.altKey && e.key === "/" && ws.editable(page)) {
      e.preventDefault();
      index = ed.state.selection.$from.index(0);
      const rect = dom.children[index]?.getBoundingClientRect();
      handle.dispatchEvent(
        new MouseEvent("contextmenu", {
          clientX: rect?.left,
          clientY: rect?.top,
        }),
      );
    }
  });

  // Opening a link takes a deliberate modifier click while editing.
  dom.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement).closest("a");
    if (!target) return;
    e.preventDefault();
    if ((e.ctrlKey || e.metaKey) && /^https?:/.test(target.protocol))
      window.open(target.href, "_blank", "noopener,noreferrer");
  });
  const at = (y: number) =>
    [...dom.children].findIndex((el) => el.getBoundingClientRect().bottom >= y);
  root.onmousemove = (e) => {
    if (!ws.editable(page) || dragging) return;
    index = at(e.clientY);
    const el = dom.children[index];
    if (!el) {
      handle.hidden = true;
      return;
    }
    const rect = el.getBoundingClientRect();
    place(handle, dom.getBoundingClientRect().left - 29, rect.top);
  };
  const clearDrop = () => {
    for (const el of dom.children) el.classList.remove("dropBefore");
  };
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || index < 0) return;
    e.preventDefault();
    dragging = true;
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove = (e) => {
    if (!dragging) return;
    clearDrop();
    dom.children[at(e.clientY)]?.classList.add("dropBefore");
  };
  handle.onlostpointercapture = () => {
    dragging = false;
    handle.hidden = true;
    clearDrop();
  };
  handle.onpointerup = (e) => {
    if (!dragging) return;
    const rect = root.getBoundingClientRect();
    if (
      e.clientX < rect.left - 30 ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom + 25
    )
      return;
    const next = at(e.clientY);
    const { doc, tr } = ed.state;
    const src = doc.maybeChild(index);
    if (!src) return;
    let a = 0,
      b = 0;
    doc.forEach((_, pos, i) => {
      if (i === index) a = pos;
      if (i === next) b = pos;
    });
    if (next < 0) b = doc.content.size;
    if (b !== a && b !== a + src.nodeSize)
      ed.view.dispatch(
        tr
          .delete(a, a + src.nodeSize)
          .insert(b > a ? b - src.nodeSize : b, src),
      );
  };

  const hide = () => {
    handle.hidden = true;
    close();
  };
  const pane = document.getElementById("content")!;
  pane.addEventListener("scroll", hide);
  return () => {
    pane.removeEventListener("scroll", hide);
    ed.destroy();
    for (const el of [bar, menu, handle]) el.remove();
  };
}
