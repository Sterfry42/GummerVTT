import { contextMenu, pickAction, type Action } from "./commands";
import { groups, type Group } from "./packages/policy";
import { Node } from "@tiptap/core";
import { uid, type Page } from "./packages/registry";
import {
  statistics,
  normalize,
  blocks,
  type Stats,
  type StatRow,
  type StatSource,
} from "./statistics";
import type { Workspace } from "./storage";
import "./structured.css";
export const blankStat = (name = ""): StatRow => ({ id: uid(), name, base: 0 });
export function structured(w: Workspace, page: Page, open: (p: Page) => void) {
  return ["statistics", "subpages", "contentsList"].map((name) =>
    Node.create({
      name,
      group: "block",
      atom: true,
      addAttributes: () =>
        name === "statistics"
          ? {
              rows: { default: [] },
              sources: { default: [] },
              hideBase: { default: false },
            }
          : {},
      renderHTML: () => ["div", { "data-structured": name }, name],
      addNodeView:
        () =>
        ({ node, editor, getPos }) => {
          const dom = document.createElement("section");
          dom.className = "structured";
          dom.contentEditable = "false";
          dom.dataset.id = node.attrs.id;
          function draw() {
            const pos = getPos();
            if (pos === undefined) return;
            const t = structuredClone(node.attrs) as Stats;
            const expanded = dom.querySelector("details")?.open;
            const edit = w.editable(page);
            function save() {
              const at = getPos();
              const settings = dom.querySelector("details")?.open;
              if (
                at === undefined ||
                !w.editable(page) ||
                editor.state.doc.nodeAt(at) !== node
              )
                return;
              editor.view.dispatch(
                editor.state.tr.setNodeMarkup(at, undefined, t),
              );
              if (settings) {
                const next = editor.view.nodeDOM(at) as HTMLElement | null;
                const details = next?.querySelector("details");
                if (details) details.open = true;
              }
            }
            dom.replaceChildren();
            function element<K extends keyof HTMLElementTagNameMap>(
              tag: K,
              parent: HTMLElement = dom,
              text = "",
            ) {
              const el = document.createElement(tag);
              el.textContent = text;
              parent.append(el);
              return el;
            }
            function button(
              parent: HTMLElement,
              label: string,
              run: () => void,
            ) {
              const b = element("button", parent, label);
              b.type = "button";
              b.onclick = run;
              return b;
            }
            if (name === "subpages") {
              for (const p of w.list)
                if (p.parentId === page.id && !p.boardOnly)
                  button(dom, p.title, () => open(p));
              if (!dom.childElementCount) dom.textContent = "No subpages";
              return;
            }
            if (name === "contentsList") {
              editor.state.doc.descendants((n, at) => {
                if (n.type.name === "heading" && n.attrs.id) {
                  const id = n.attrs.id;
                  button(dom, n.textContent || "Untitled heading", () => {
                    editor.state.doc.descendants((h, i) => {
                      if (h.attrs.id === id)
                        editor
                          .chain()
                          .focus(i + 1)
                          .scrollIntoView()
                          .run();
                    });
                  }).style.marginLeft = n.attrs.level - 1 + "em";
                }
              });
              if (!dom.childElementCount) dom.textContent = "No headings";
              return;
            }
            const { names, warnings, results } = statistics(w, t, page);
            const list = element("datalist");
            list.id = uid();
            for (const n of new Set([
              ...names,
              ...t.rows.map((r) => r.name),
              "Health",
              "Armor Class",
              "Strength Saving Throw",
            ]))
              if (n) list.append(new Option(n, n));
            element(
              "div",
              dom,
              "Statistic · " +
                (t.rows.some((r) => r.metric)
                  ? "Calculated"
                  : t.sources.length
                    ? t.hideBase
                      ? "Total"
                      : "Base · Total"
                    : "Value"),
            );
            const detail = element("div");
            for (const [i, r] of t.rows.entries()) {
              const line = element("div");
              const input = element("input", line);
              input.value = r.name;
              input.placeholder = "Statistic";
              input.ariaLabel = "Statistic";
              input.disabled = !edit;
              input.setAttribute("list", list.id);
              input.onchange = () => {
                r.name = input.value;
                save();
              };
              if (!r.metric && (!t.hideBase || !t.sources.length)) {
                const value = element("input", line);
                value.value = String(r.base);
                value.ariaLabel = "Base · " + r.name;
                value.inputMode = "decimal";
                value.disabled = !edit;
                value.onchange = () => {
                  const n = Number(value.value);
                  if (!value.value.trim() || !Number.isFinite(n)) {
                    value.setCustomValidity("Enter a finite number");
                    value.reportValidity();
                    return;
                  }
                  r.base = n;
                  save();
                };
                value.oninput = () => value.setCustomValidity("");
              }
              if (t.sources.length || r.metric) {
                const c = results.get(r);
                if (c)
                  button(line, String(c.value), () => {
                    detail.replaceChildren();
                    element(
                      "strong",
                      detail,
                      r.name +
                        " · " +
                        (r.metric ?? r.operation ?? "sum") +
                        " · " +
                        c.value,
                    );
                    for (const x of c.contributions) {
                      const p = x.source && w.pages.get(x.source);
                      const text = x.label + " " + x.value;
                      if (p) button(detail, text, () => open(p));
                      else element("span", detail, text);
                    }
                  }).title = "Show breakdown";
              }
              if (edit) {
                const opts = button(line, "⋯", () => {});
                opts.ariaLabel = "Row options · " + r.name;
                const actions: Action[] = [
                  {
                    id: "stat.moveUp",
                    label: "Move up",
                    visible: () => i > 0,
                    run: () => {
                      t.rows.splice(i - 1, 0, ...t.rows.splice(i, 1));
                      save();
                    },
                  },
                  {
                    id: "stat.aggregate",
                    label: "Calculate",
                    visible: () => !r.metric,
                    run: () => {},
                    children: (
                      ["sum", "count", "average", "min", "max"] as const
                    ).map((op) => ({
                      id: "stat.aggregate." + op,
                      label: op[0].toUpperCase() + op.slice(1),
                      hint:
                        (r.operation ?? "sum") === op ? "Current" : undefined,
                      run: () => {
                        r.operation = op;
                        save();
                      },
                    })),
                  },
                  {
                    id: "stat.remove",
                    label: "Remove statistic",
                    destructive: true,
                    run: () => {
                      t.rows.splice(i, 1);
                      save();
                    },
                  },
                ];
                opts.onclick = line.oncontextmenu = (e) =>
                  contextMenu(e, actions);
              }
            }
            dom.append(detail);
            for (const warning of warnings) element("small", dom, warning);
            if (!edit) return;
            button(dom, "Add statistic", () => {
              t.rows.push(blankStat());
              save();
            });
            const missing = [...new Set(names.map(normalize))].filter(
              (n) => !t.rows.some((r) => normalize(r.name) === n),
            );
            if (missing.length)
              button(
                dom,
                "Add missing statistics (" + missing.length + ")",
                () => {
                  for (const name of missing)
                    t.rows.push(
                      blankStat(names.find((s) => normalize(s) === name)),
                    );
                  save();
                },
              );
            const more = element("details");
            more.open = !!expanded;
            element("summary", more, "Statistics settings");
            if (t.sources.length)
              button(more, t.hideBase ? "Show base" : "Hide base", () => {
                t.hideBase = !t.hideBase;
                save();
              });
            for (const [i, s] of t.sources.entries()) {
              const p = w.list.find((p) => p.id === s.page);
              const line = element(
                "div",
                more,
                (p?.title ?? "Unavailable") +
                  (s.collection ? " · " + groups[s.collection] : ""),
              );
              if (p?.database && !s.block) {
                const condition = element("select", line);
                condition.ariaLabel = "Include entries";
                condition.add(new Option("All entries", ""));
                for (const f of p.database.localFields ?? [])
                  if (f.kind === "check")
                    condition.add(new Option(f.name + " = true", f.id));
                condition.value = s.condition ?? "";
                condition.onchange = () => {
                  s.condition = condition.value;
                  save();
                };
                button(
                  line,
                  s.quantity ? "Count each once" : "Multiply by quantity",
                  () => {
                    s.quantity = !s.quantity;
                    save();
                  },
                );
              }
              button(line, "Remove source", () => {
                t.sources.splice(i, 1);
                save();
              });
            }
            const sources: Action[] = [];
            const option = (label: string, source: StatSource) =>
              sources.push({
                id:
                  "stat.source." +
                  source.page +
                  "." +
                  (source.block ?? source.collection ?? ""),
                label,
                run: () => {
                  t.sources.push(source);
                  save();
                },
              });
            for (const p of w.list) {
              if (
                p.boardOnly ||
                (w.referencePages && !w.referencePages.has(p.id))
              )
                continue;
              const tables = blocks(w.docs.get(p.id));
              if (p.typeId === "five.pc")
                for (const collection of Object.keys(groups) as Group[])
                  option(p.title + " · " + groups[collection], {
                    page: p.id,
                    collection,
                  });
              else if (p.database || (p !== page && tables.length))
                option(p.title, { page: p.id });
              for (const b of tables)
                if (b.id && b.id !== t.id)
                  option(p.title + " · " + (b.rows[0]?.name || "Statistics"), {
                    page: p.id,
                    block: b.id,
                  });
            }
            if (sources.length)
              button(more, "Add source…", () =>
                pickAction("Add source", sources),
              );
          }
          const events = [
            "page-tree",
            "property-update",
            "art-change",
            "structured-update",
          ];
          const refresh = () => {
            if (dom.isConnected && !dom.contains(document.activeElement))
              draw();
          };
          events.forEach((e) => window.addEventListener(e, refresh));
          draw();
          return {
            dom,
            ignoreMutation: () => true,
            stopEvent: () => true,
            destroy: () =>
              events.forEach((e) => window.removeEventListener(e, refresh)),
          };
        },
    }),
  );
}
