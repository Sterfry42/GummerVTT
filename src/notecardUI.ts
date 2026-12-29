import { searchField } from "./controls";
import { statisticsDependOn } from "./statistics";
import { dependsOn } from "./membership";
import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import { words } from "./sections";
import { search as searchPages } from "./catalog";
import { sheetFor } from "./entities";
import { workspacePanels } from "./panels";
import { face } from "./identity";
import { lookup, type Entry } from "./library";
import { pageDrag, headingDrag, hidePreview } from "./references";
import { contextMenu, actionButton } from "./commands";
import {
  insert,
  move,
  remove,
  migrate,
  resolveSource,
  preview,
  selected,
  visible,
  upgrade,
  type Card,
  type Source,
  type Resolved,
} from "./notecards";
import "./notecards.css";

const drag = "application/x-gummer-notecard";
function node<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  cls = "",
  text = "",
) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  host.append(el);
  return el;
}
function button(
  host: HTMLElement,
  label: string,
  run: () => void,
  short = label,
) {
  const b = actionButton(host, { label, run });
  b.textContent = short;
  b.ariaLabel = b.title = label;
  return b;
}
function popup(title: string) {
  const d = node(document.body, "dialog", "cardDialog");
  d.ariaLabel = title;
  const row = node(d, "div", "cardRow");
  node(row, "strong", "", title);
  button(row, "Close", () => d.close(), "×");
  d.onclose = () => d.remove();
  d.showModal();
  return d;
}
export function mountCards(
  w: Workspace,
  follow: (p: Page, id?: string) => void,
  reveal: (p: Page) => void,
  openEntry: (e: Entry) => void,
) {
  const panels = workspacePanels;
  if (!panels || panels.content("notecards")) return;
  const before = w.layout.pins?.length;
  const cards = migrate(w);
  const host = document.createElement("div");
  host.className = "notecards";
  const bar = node(host, "div", "cardRow");
  const count = node(bar, "small");
  const plus = button(bar, "Add a reference", picker, "+ Add");
  const grid = node(host, "div", "cardGrid");
  count.ariaLive = "polite";
  const empty = node(
    host,
    "div",
    "cardEmpty",
    "Keep something close at hand. Drag a page or entity here, or add a reference.",
  );
  const show = panels.add({
    id: "notecards",
    title: "Notecards",
    scope: "campaign",
    content: host,
  });
  const views = new Map<Card, ReturnType<typeof make>>();
  let dialog: HTMLDialogElement | undefined, viewer: Card | undefined;
  let refreshPicker: (() => void) | undefined;
  function picker() {
    const d = (dialog = popup("Add to Notecards"));
    const input = searchField(d, "Search pages and libraries", search);
    const list = node(d, "div", "cardResults");
    function search() {
      list.replaceChildren();
      const q = input.value.trim().toLowerCase();
      function option(page: string, title: string) {
        const item = button(list, title, () => {
          d.close();
          add({ page });
        });
        const source = w.pages.get(page);
        if (source) item.prepend(face(w, { page: source }));
      }
      const matches = new Set(
        searchPages(w, q)
          .map((hit) => hit.page)
          .filter((p) => visible(w, p)),
      );
      for (const p of [...matches]
        .sort(
          (a, b) =>
            Number(b.title.toLowerCase() === q) -
            Number(a.title.toLowerCase() === q),
        )
        .slice(0, 50))
        option(p.id, p.title);
      for (const e of lookup(w, q)) option(e.id, e.title + " · " + e.group);
      if (!list.childElementCount) list.textContent = "No matches";
    }
    input.onkeydown = (e) => {
      if (e.key === "Enter") list.querySelector("button")?.click();
    };
    refreshPicker = search;
    search();
    input.focus();
  }
  function read(c: Card, r: Resolved) {
    if (r.library) return openEntry(r.library);
    const p = r.page!;
    if (!w.layout.tabletop) return follow(p, r.blockId);
    if (!c.heading && !c.blockId && sheetFor(w, p.typeId)) return reveal(p);
    viewer = c;
    const d = (dialog = popup(r.title));
    node(d, "div", "cardText", r.text || "No text to preview");
    button(d, "Open in Notebook", () => {
      d.close();
      const current = resolveSource(w, c);
      if (current?.page) follow(current.page, current.blockId);
    });
  }
  function configure(c: Card) {
    const r = resolveSource(w, c);
    if (!r) return;
    viewer = c;
    const fields = preview(r, c),
      chosen = selected(fields, c);
    const d = (dialog = popup("Visible fields"));
    let change: Source | undefined;
    if (r.page && !r.library) {
      const sections = node(d, "select");
      sections.ariaLabel = "Page or section";
      const sources: Source[] = [{ page: c.page }];
      sections.add(new Option("Entire page", "0"));
      for (const n of w.docs.get(c.page)?.content ?? []) {
        if (n.type !== "heading" || !words(n).trim()) continue;
        const ref = { page: c.page, blockId: n.attrs?.id, heading: words(n) };
        const i = sources.push(ref) - 1;
        sections.add(new Option(ref.heading, String(i)));
        if (c.blockId ? ref.blockId === c.blockId : c.heading === ref.heading)
          sections.selectedIndex = i;
      }
      if (sources.length === 1) sections.remove();
      else {
        const initial = sections.selectedIndex;
        sections.onchange = () => {
          change =
            sections.selectedIndex === initial
              ? undefined
              : sources[sections.selectedIndex];
          list.hidden = !!change;
        };
      }
    }
    const list = node(d, "div", "cardChoices");
    if (!fields.length) list.textContent = "No preview fields available.";
    for (const f of [...chosen, ...fields.filter((f) => !chosen.includes(f))]) {
      const row = node(list, "div", "cardRow");
      const label = node(row, "label");
      const check = node(label, "input");
      check.type = "checkbox";
      check.value = f.id;
      check.checked = chosen.includes(f);
      label.append(f.label);
      button(
        row,
        "Move " + f.label + " up",
        () => {
          if (row.previousElementSibling)
            list.insertBefore(row, row.previousElementSibling);
          check.focus();
        },
        "↑",
      );
      button(
        row,
        "Move " + f.label + " down",
        () => {
          row.nextElementSibling?.after(row);
          check.focus();
        },
        "↓",
      );
    }
    button(d, "Restore defaults", () => {
      delete c.fields;
      d.close();
      save(c);
    });
    button(d, "Apply", () => {
      if (change) {
        const updated = upgrade(w, change);
        c.blockId = updated.blockId;
        c.heading = c.blockId ? undefined : updated.heading;
        delete c.fields;
        d.close();
        save(c);
        return;
      }
      c.fields = Array.from(
        list.querySelectorAll<HTMLInputElement>("input:checked"),
        (i) => i.value,
      );
      d.close();
      save(c);
    });
  }
  function save(c?: Card) {
    sync(new Set(c ? [c.page] : []));
    w.commit();
    if (!c) {
      plus.focus();
      return;
    }
    const view = views.get(c)!;
    view.primary.focus({ preventScroll: true });
    view.el.scrollIntoView({ block: "nearest" });
    view.el.classList.remove("located");
    void view.el.offsetWidth;
    view.el.classList.add("located");
    window.setTimeout(() => view.el.classList.remove("located"), 950);
  }
  function add(source: Source, index?: number) {
    if (!resolveSource(w, source)) return;
    const c = insert(cards, upgrade(w, source), index);
    show(true);
    save(c);
  }
  function make(c: Card) {
    const el = node(grid, "div", "noteCard");
    el.draggable = true;
    el.ondragstart = (e) => {
      e.stopPropagation();
      e.dataTransfer!.setData(drag, c.id);
    };
    el.ondragend = clear;
    const row = node(el, "div", "cardRow");
    function open() {
      const r = resolveSource(w, c);
      if (r) read(c, r);
    }
    const primary = button(row, "Open reference", open);
    primary.className = "cardTitle";
    const fold = button(row, "Collapse card", () => {
      c.folded = !c.folded;
      save(c);
      fold.focus();
    });
    const more = button(row, "Card actions", () => {}, "⋯");
    const body = node(el, "div", "cardPreview");
    el.onclick = (e) => {
      if (!(e.target as Element).closest("button,.cardGrip")) open();
    };
    const grip = node(el, "div", "cardGrip");
    grip.title = "Drag to resize";
    function size(width: number, height: number) {
      c.width = Math.min(3, Math.max(1, width));
      c.height = Math.min(6, Math.max(1, height));
      layout();
    }
    function layout() {
      el.style.setProperty("--span", String(c.width));
      el.style.setProperty("--rows", String(c.height));
      el.classList.toggle("shut", !!c.folded);
      fold.ariaExpanded = String(!c.folded);
      body.inert = !!c.folded;
      fold.textContent = c.folded ? "›" : "⌄";
      fold.ariaLabel = fold.title = c.folded ? "Expand card" : "Collapse card";
    }
    grip.onpointerdown = (e) => {
      e.preventDefault();
      el.draggable = false;
      grip.setPointerCapture(e.pointerId);
      const { width, height } = c;
      grip.onpointermove = (ev) =>
        size(
          width + Math.round((ev.clientX - e.clientX) / 220),
          height + Math.round((ev.clientY - e.clientY) / 42),
        );
      grip.onpointercancel = () => size(width, height);
      grip.onlostpointercapture = () => {
        grip.onpointermove = null;
        el.draggable = true;
        w.commit();
      };
    };
    function menu(e: MouseEvent) {
      const i = cards.indexOf(c),
        r = resolveSource(w, c);
      const resize = (dx: number, dy: number) => {
        size(c.width + dx, c.height + dy);
        save(c);
      };
      contextMenu(e, [
        {
          id: "card.open",
          label:
            r?.page &&
            w.layout.tabletop &&
            !c.blockId &&
            !c.heading &&
            sheetFor(w, r.page.typeId)
              ? "Open sheet"
              : "Open reference",
          visible: () => !!r,
          run: open,
        },
        ...(r
          ? [
              {
                id: "card.fields",
                label: "Configure fields",
                run: () => configure(c),
              },
              ...(r.library || !w.layout.tabletop
                ? []
                : [
                    {
                      id: "card.notebook",
                      label: "Open in Notebook",
                      run: () => {
                        const now = resolveSource(w, c);
                        if (now?.page) follow(now.page, now.blockId);
                      },
                    },
                  ]),
            ]
          : []),
        {
          id: "card.move",
          label: "Move",
          run: () => {},
          visible: () => cards.length > 1,
          children: [
            {
              id: "card.earlier",
              label: "Move earlier",
              enabled: () => i > 0,
              run: () => {
                move(cards, c, i - 1);
                save(c);
              },
            },
            {
              id: "card.later",
              label: "Move later",
              enabled: () => i < cards.length - 1,
              run: () => {
                move(cards, c, i + 1);
                save(c);
              },
            },
          ],
        },
        {
          id: "card.resize",
          label: "Resize",
          run: () => {},
          children: [
            {
              id: "card.wider",
              label: "Wider",
              enabled: () => c.width < 3,
              run: () => resize(1, 0),
            },
            {
              id: "card.narrower",
              label: "Narrower",
              enabled: () => c.width > 1,
              run: () => resize(-1, 0),
            },
            {
              id: "card.taller",
              label: "Taller",
              enabled: () => c.height < 6,
              run: () => resize(0, 1),
            },
            {
              id: "card.shorter",
              label: "Shorter",
              enabled: () => c.height > 1,
              run: () => resize(0, -1),
            },
          ],
        },
        {
          id: "card.duplicate",
          label: "Duplicate card",
          run: () => save(insert(cards, c, i + 1, c)),
        },
        {
          id: "card.remove",
          destructive: true,
          label: "Remove card",
          run: () => {
            remove(cards, c);
            save(cards[i] ?? cards[i - 1]);
          },
        },
      ]);
    }
    more.onclick = menu;
    el.oncontextmenu = menu;
    function update() {
      layout();
      const scroll = body.scrollTop;
      const r = resolveSource(w, c);
      primary.replaceChildren();
      body.replaceChildren();
      primary.ariaDisabled = String(!r);
      primary.ariaLabel = primary.title = r
        ? "Open " + r.title
        : "Reference unavailable";
      if (!r) {
        primary.textContent = "Reference unavailable";
        body.textContent = "Remove this card or try again later.";
        return;
      }
      if (r.page) primary.append(face(r.workspace, { page: r.page }));
      const label = node(primary, "span");
      node(label, "strong", "", r.title);
      node(label, "small", "", r.subtitle);
      for (const f of selected(preview(r, c), c)) {
        const line = node(body, "span");
        if (f.id !== "excerpt") node(line, "b", "", f.label + " ");
        line.append(
          f.value.length > 600 ? f.value.slice(0, 599) + "..." : f.value,
        );
      }
      body.scrollTop = scroll;
    }
    return { el, primary, update };
  }
  function sync(ids?: Set<string>) {
    const active = new Set(cards);
    for (const [c, v] of views)
      if (!active.has(c)) {
        v.el.remove();
        views.delete(c);
      }
    cards.forEach((c, i) => {
      let view = views.get(c);
      if (!view) {
        view = make(c);
        views.set(c, view);
      }
      if (grid.children[i] !== view.el)
        grid.insertBefore(view.el, grid.children[i] ?? null);
      if (!ids || ids.has(c.page)) view.update();
    });
    count.textContent =
      cards.length + " reference" + (cards.length === 1 ? "" : "s");
    empty.hidden = !!cards.length;
  }
  let at = 0;
  function clear() {
    host.classList.remove("receiving");
    grid
      .querySelectorAll(".insertBefore,.insertAfter")
      .forEach((el) => el.classList.remove("insertBefore", "insertAfter"));
  }
  host.ondragover = (e) => {
    if (!e.dataTransfer?.types.some((t) => t === pageDrag || t === drag))
      return;
    e.preventDefault();
    e.stopPropagation();
    hidePreview();
    clear();
    host.classList.add("receiving");
    const target = (e.target as Element).closest(".noteCard");
    at = cards.length;
    if (target) {
      const rect = target.getBoundingClientRect();
      const after =
        rect.width > grid.clientWidth * 0.75
          ? e.clientY > rect.top + rect.height / 2
          : e.clientX > rect.left + rect.width / 2;
      at = Array.from(grid.children).indexOf(target) + Number(after);
      target.classList.add(after ? "insertAfter" : "insertBefore");
    }
  };
  host.ondragleave = (e) => {
    if (!host.contains(e.relatedTarget as Node)) clear();
  };
  host.ondrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    clear();
    const c = cards.find((c) => c.id === e.dataTransfer?.getData(drag));
    if (c) {
      move(cards, c, at - Number(cards.indexOf(c) < at));
      save(c);
    } else
      add(
        {
          page: e.dataTransfer!.getData(pageDrag),
          blockId: e.dataTransfer!.getData(headingDrag) || undefined,
        },
        at,
      );
  };
  w.refreshCards = (ids) => {
    if (ids && !ids.size) return;
    if (ids) {
      for (const [c, v] of views)
        if (
          statisticsDependOn(w, c.page, ids) ||
          dependsOn(w.pages.get(c.page), ids)
        )
          v.update();
    } else sync();
    if (dialog?.open) {
      if (dialog.querySelector(".cardResults")) {
        refreshPicker?.();
        return;
      }
      if (viewer && dialog.querySelector(".cardText")) {
        if (ids && !ids.has(viewer.page)) return;
        const r = resolveSource(w, viewer);
        if (r) {
          dialog.querySelector("strong")!.textContent = r.title;
          dialog.querySelector(".cardText")!.textContent = r.text;
          return;
        }
      }
      if (
        !ids ||
        dialog.querySelector(".cardText") ||
        (viewer && ids.has(viewer.page) && !resolveSource(w, viewer))
      )
        dialog.close();
    }
  };
  panels.onDispose = () => {
    dialog?.close();
    w.refreshCards = undefined;
  };
  host.addEventListener("add-notecard", (e) =>
    add((e as CustomEvent<Source>).detail),
  );
  sync();
  if (before !== w.layout.pins?.length) w.commit();
}
