import { pictures, savePictures, type Pictures } from "./artworkUI";
import { portrait } from "./sections";
import { url } from "./view";
import {
  category,
  selectable,
  lineageIds,
  lineages,
  featAvailable,
  spellPicks,
} from "./packages/choices";
import { categories, paragraphs, ruleText } from "./choiceUI";
import { columns } from "./packages/ruleTables";
import { searchIndex } from "./searchTerms.ts";
import { type Workspace } from "./storage";
import { readSheet, writeSheet } from "./sections";
import { addMember, convert } from "./membership";
import { type Page } from "./packages/registry";
import {
  abilities,
  key,
  modifier,
  proficiency,
  recordType,
  type Record5,
} from "./packages/revised";
import { isType } from "./packages/policy";
import {
  prefix,
  composition,
  progression,
  type Component,
} from "./packages/components";
import { manualTraining, slots } from "./packages/pc";
import {
  applySlots,
  capacities,
  readPicks,
  skillPlan,
  writePicks,
  type Picks,
} from "./packages/advancement";
import { roll } from "./dice";
import "./guided.css";

type Draft = {
  name: string;
  tab?: string;
  allFeats?: boolean;
  roles: Record<string, string>;
  scores: Record<string, number>;
  levels: number[];
  extra: string;
  extraLevel: number;
  picks: Picks;
  items: string[];
  feats: string[];
  book: string[];
  prepared: string[];
  hp?: number;
  rolls?: number[];
  quantities?: Record<string, number>;
  art?: Pictures;
  autoSlots: boolean;
  open: string[];
  revision?: number;
};
function el<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  k: K,
  text = "",
  cls = "",
) {
  const child = document.createElement(k);
  child.className = cls;
  child.textContent = text;
  parent.append(child);
  return child;
}
function button(host: HTMLElement, label: string, run: () => void) {
  const b = el(host, "button", label);
  b.type = "button";
  b.onclick = run;
  return b;
}
function checkbox(
  host: HTMLElement,
  text: string,
  checked: boolean,
  change: (v: boolean) => void,
) {
  const label = el(host, "label", "", "pick"),
    input = el(label, "input");
  input.type = "checkbox";
  input.checked = checked;
  input.onchange = () => change(input.checked);
  el(label, "span", text);
  return input;
}
function toggle(list: string[], v: string, yes: boolean) {
  if (yes && !list.includes(v)) list.push(v);
  else if (!yes && list.includes(v)) list.splice(list.indexOf(v), 1);
}
export function guided(
  w: Workspace,
  rows: Record5[],
  show: (p: Page) => void,
  page?: Page,
  onboard?: { key: string; name: string },
  initialName = "",
) {
  const prior = page && readSheet(w, page);
  const parts = prior ? (composition(prior)?.parts ?? []) : [];
  const classes = parts.filter((c) => c.type === "five.class");
  const existing = (kind: string) =>
    parts.find((c) =>
      kind === "lineage"
        ? lineageIds.has(c.record?.id ?? "")
        : c.type === "five." + kind,
    );
  const index = new Map(rows.map((r) => [prefix + r.id, r]));
  const kinds = ["class", "race", "background", "subclass", "lineage"];
  const items = rows
    .filter((r) => selectable(r) && isType(recordType(r), "core.item"))
    .sort((a, b) => a.name.localeCompare(b.name));
  const spells = rows
    .filter((r) => r.kind === "spell")
    .sort(
      (a, b) =>
        Number(a.fields.level) - Number(b.fields.level) ||
        a.name.localeCompare(b.name),
    );
  const storage =
    "gummer.build." +
    (onboard?.key ??
      [w.user, w.scope, page?.id ?? "new" + initialName].join("."));
  const initial: Draft = {
    name: page?.title ?? onboard?.name ?? initialName,
    roles: Object.fromEntries(
      kinds.map((k) => [k, existing(k)?.entry.source ?? ""]),
    ),
    scores: Object.fromEntries(
      abilities.map((k, i) => [
        k,
        Number(prior?.properties[key(k)] ?? [15, 14, 13, 12, 10, 8][i]),
      ]),
    ),
    levels: classes.length
      ? classes.map((c) => Number(c.entry.values["local.level"] ?? 1))
      : [1],
    extra: "",
    extraLevel: 1,
    picks: page ? readPicks(w.docs.get(page.id)!) : {},
    items: [],
    feats: [],
    book: [],
    prepared: [],
    autoSlots: !classes.length,
    open: ["Class"],
    revision: page?.revision,
  };
  if (prior && classes.length === 1) {
    const track =
      classes[0].record?.tables?.["Class rules"]?.[0]?.Progression ?? "";
    const limits = capacities(track, initial.levels[0]);
    initial.autoSlots = slots(prior).counts.every(
      ([, max], i) => max === limits[i],
    );
  }
  let draft = structuredClone(initial);
  const dialog = el(document.body, "dialog", "", "five guide");
  dialog.ariaLabel = "Guided 5e character";
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  const header = el(dialog, "header");
  el(header, "h2", classes.length ? "Advance character" : "Build a character");
  const notice = el(header, "small");
  notice.role = "status";
  const layout = el(dialog, "div", "", "guideBody"),
    steps = el(layout, "div", "", "guideSteps"),
    preview = el(layout, "aside");
  const jumps = el(layout, "div", "", "stepLinks");
  layout.prepend(jumps);
  const footer = el(dialog, "footer");
  const error = el(footer, "small");
  error.role = "alert";
  const search: Record<string, string> = {};
  const filters: Record<string, string> = {};
  const browsing = new Set<string>();
  let allSpells = false;
  const inspect = el(dialog, "dialog", "", "five guideRule");
  const info = (r: Record5) => {
    inspect.replaceChildren();
    button(inspect, "Back to choices", () => inspect.close());
    el(inspect, "h2", r.name);
    ruleText(inspect, r, rows, info);
    for (const [k, v] of Object.entries(r.fields))
      if (!["identifier", "parent"].includes(k) && v)
        el(inspect, "p", k.replace(/([A-Z])/g, " $1") + " · " + v);
    const features = el(inspect, "div", "", "featureLevels");
    for (const [level, id] of r.grants) {
      const child = index.get(prefix + id);
      if (child)
        button(
          features,
          (level ? "Level " + level + " · " : "") + child.name,
          () => info(child),
        );
    }
    for (const [name, entries] of Object.entries(r.tables ?? {})) {
      if (
        !entries.length ||
        ![
          "Class rules",
          "Training",
          "Scaling",
          "Ability improvements",
          "Weapon options",
          "Starting equipment",
          "Progression",
        ].includes(name)
      )
        continue;
      if (name === "Progression" && features.childElementCount) continue;
      const details = el(inspect, "details");
      el(details, "summary", name);
      const table = el(el(details, "div", "", "ruleGrid"), "table"),
        head = el(table, "tr");
      const keys = columns(entries).filter(
        (k) => !["Group", "Row", "Type"].includes(k),
      );
      for (const key of keys) el(head, "th", key);
      for (const entry of entries) {
        if (name === "Starting equipment" && !entry.Item) continue;
        const row = el(table, "tr");
        for (const k of keys) {
          const v = entry[k] ?? "",
            child = index.get(prefix + v),
            cell = el(row, "td");
          if (child) button(cell, child.name, () => info(child));
          else
            cell.textContent = /^\w+\.\w{10,}$/.test(v) ? "See source rule" : v;
        }
      }
    }
    if (!inspect.open) inspect.showModal();
    inspect.scrollTop = 0;
  };
  function save() {
    try {
      sessionStorage.setItem(storage, JSON.stringify(draft));
      notice.textContent = "Draft saved in this tab";
      return true;
    } catch {
      notice.textContent = "Draft storage unavailable";
      return false;
    }
  }
  function clear() {
    try {
      sessionStorage.removeItem(storage);
    } catch {}
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) ?? "null");
    if (saved && saved.revision === initial.revision) {
      draft = saved;
      notice.textContent = "Draft restored";
    }
  } catch {}
  function number(
    host: HTMLElement,
    label: string,
    value: number,
    max: number,
    change: (v: number) => void,
    min = 1,
  ) {
    const field = el(host, "label", label),
      input = el(field, "input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    input.onchange = () => {
      const v = Number(input.value);
      if (!Number.isInteger(v) || v < min || v > max) {
        input.value = String(value);
        return;
      }
      change(v);
      redraw();
    };
    return input;
  }
  const record = (kind: string) =>
    draft.roles[kind]
      ? (index.get(draft.roles[kind]) ?? existing(kind)?.record)
      : undefined;
  const oldLevel = classes.length ? initial.levels[0] : 0;
  function compute() {
    const klass = record("class"),
      level = draft.levels[0];
    const threshold = Number(
      klass?.tables?.Milestones?.find((r) => r.Rule === "Subclass")?.Level ?? 3,
    );
    const sub = record("subclass");
    const canSub = !!klass && level >= threshold,
      validSub =
        canSub && !!sub && sub.fields.parent === klass?.fields.identifier;
    const total =
      draft.levels.reduce((a, b) => a + b, 0) +
      (draft.extra ? draft.extraLevel : 0);
    const proposed: Component[] = [];
    function add(r: Record5 | undefined, l = 1) {
      if (r)
        proposed.push({
          record: r,
          title: r.name,
          type: recordType(r),
          properties: {},
          entry: {
            id: r.id,
            source: prefix + r.id,
            values: { "local.level": l },
          },
        });
    }
    add(klass, level);
    classes.slice(1).forEach((c, i) => add(c.record, draft.levels[i + 1]));
    add(index.get(draft.extra), draft.extraLevel);
    add(record("race"));
    add(record("lineage"));
    add(record("background"));
    if (validSub) add(sub);
    for (const c of parts.filter(
      (c) => c.type === "five.feat" && !lineageIds.has(c.record?.id ?? ""),
    ))
      add(c.record);
    for (const id of draft.feats) add(index.get(id));
    const rules = progression(proposed, total);
    const plan = skillPlan(
      rules,
      draft.picks,
      prior ? manualTraining(prior, "skills") : new Set(),
    );
    const die = Number(String(klass?.fields.hitDie ?? "d8").slice(1)) || 8,
      con = modifier(draft.scores.con);
    const oldMax = Number(prior?.properties[key("max")] ?? 0);
    const hp =
      draft.hp ??
      (oldLevel
        ? oldMax +
          Math.max(0, level - oldLevel) * Math.max(1, die / 2 + 1 + con)
        : Math.max(1, die + con) +
          (level - 1) * Math.max(1, die / 2 + 1 + con));
    const casting = klass?.tables?.["Class rules"]?.[0];
    const caps = capacities(casting?.Progression ?? "", level);
    const single = classes.length <= 1 && !draft.extra;
    const scale = (key: string) =>
      rules.scales.get(klass?.name + " · " + key)?.value;
    return {
      level,
      total,
      klass,
      die,
      con,
      oldMax,
      hp,
      threshold,
      canSub,
      validSub,
      rules,
      plan,
      caps,
      single,
      casting,
      maxPrepared: scale("max-prepared"),
      cantrips: scale("cantrips-known"),
    };
  }
  const groups = new Map<string, HTMLDetailsElement>();
  const tabs = new Map<string, HTMLButtonElement>();
  function activate(name: string, reset = true) {
    if (!groups.has(name)) name = "Class";
    draft.tab = name;
    for (const [key, panel] of groups) {
      panel.hidden = key !== name;
      const tab = tabs.get(key)!;
      tab.setAttribute("aria-pressed", String(key === name));
    }
    if (reset) {
      steps.scrollTop = 0;
      save();
      tabs.get(name)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  function group(name: string, summary: string) {
    const panel = el(steps, "details");
    panel.open = true;
    groups.set(name, panel);
    const tab = button(jumps, name, () => activate(name));
    tabs.set(name, tab);
    const head = el(panel, "summary");
    head.tabIndex = -1;
    head.onclick = (e) => e.preventDefault();
    el(head, "strong", name);
    el(head, "span", summary);
    return el(panel, "div", "", "stepBody");
  }
  function draw() {
    const scroll = steps.scrollTop;
    const savedResults = [
      ...steps.querySelectorAll<HTMLElement>(".guideResults"),
    ].map((node) => node.scrollTop);
    const {
      level,
      total,
      klass,
      die,
      con,
      oldMax,
      hp,
      threshold,
      canSub,
      validSub,
      rules,
      plan,
      caps,
      single,
      casting,
      maxPrepared,
      cantrips,
    } = compute();
    steps.replaceChildren();
    preview.replaceChildren();
    groups.clear();
    tabs.clear();
    jumps.replaceChildren();
    error.textContent = "";
    function choice(
      host: HTMLElement,
      k: string,
      label: string,
      options: Record5[],
    ) {
      const select = el(host, "select");
      select.ariaLabel = label;
      select.add(
        new Option(
          k === "subclass" ? "Choose subclass later" : "Choose later",
          "",
        ),
      );
      const old = existing(k);
      if (old && !index.has(old.entry.source))
        select.add(new Option(old.title, old.entry.source));
      for (const r of options) select.add(new Option(r.name, prefix + r.id));
      select.value =
        k === "subclass" && !validSub ? "" : (draft.roles[k] ?? "");
      select.onchange = () => {
        draft.roles[k] = select.value;
        if (k === "race") draft.roles.lineage = "";
        if (k === "class") {
          delete draft.hp;
          delete draft.rolls;
          if (draft.extra === select.value) draft.extra = "";
        }
        redraw();
      };
      const r = select.value ? record(k) : undefined;
      if (r) {
        const summary = r.tables?.["Class rules"]?.[0];
        el(
          host,
          "small",
          summary
            ? [
                "Hit die " + r.fields.hitDie,
                summary.Primary
                  ? "Primary · " + summary.Primary.toUpperCase()
                  : "",
                summary.Casting
                  ? "Casting · " + summary.Casting.toUpperCase()
                  : "",
              ]
                .filter(Boolean)
                .join("   /   ")
            : k === "race" && lineages[r.id]
              ? "Choose a lineage below for additional traits and spells."
              : paragraphs(r)
                  .filter((s) => !s.endsWith(" Traits"))
                  .slice(0, 3)
                  .join(" · "),
        );
        button(host, "Read " + r.name, () => info(r));
      }
    }
    const career = group(
      "Class",
      klass ? klass.name + " · Level " + level : "Choose a class",
    );
    const classOptions = rows.filter((r) => r.kind === "class");
    choice(career, "class", "Class", classOptions);
    const levels = el(career, "div", "", "guideLine");
    number(levels, "Level", level, 20, (n) => {
      draft.levels[0] = n;
      delete draft.hp;
      delete draft.rolls;
    });
    if (level < 20)
      button(levels, "Level up", () => {
        draft.levels[0]++;
        delete draft.hp;
        delete draft.rolls;

        redraw();
      });
    if (canSub)
      el(
        career,
        "strong",
        validSub
          ? "Subclass"
          : "Choose a subclass · Unlocked at level " + threshold,
        "subChoice",
      );
    if (canSub)
      choice(
        career,
        "subclass",
        "Subclass",
        rows.filter(
          (r) =>
            r.kind === "subclass" &&
            r.fields.parent === klass?.fields.identifier,
        ),
      );
    else if (klass)
      el(career, "small", "Subclass available at level " + threshold);
    const multi = el(career, "details");
    el(multi, "summary", "Multiclass");
    classes
      .slice(1)
      .forEach((c, i) =>
        number(
          multi,
          c.title + " level",
          draft.levels[i + 1],
          20,
          (n) => (draft.levels[i + 1] = n),
        ),
      );
    const extra = el(multi, "select");
    extra.ariaLabel = "Add another class";
    extra.add(new Option("Add another class…", ""));
    for (const r of classOptions)
      if (r !== klass && !classes.some((c) => c.record?.id === r.id))
        extra.add(new Option(r.name, prefix + r.id));
    extra.value = draft.extra;
    extra.onchange = () => {
      draft.extra = extra.value;
      redraw();
    };
    if (!single) {
      multi.open = true;
      if (draft.extra)
        number(
          multi,
          "Additional level",
          draft.extraLevel,
          20,
          (n) => (draft.extraLevel = n),
        );
      el(
        multi,
        "small",
        "Set multiclass HP and slots manually. The suggested HP includes only the primary class.",
      );
    }
    for (const [kind, label] of [
      ["race", "Species"],
      ["background", "Background"],
    ]) {
      const panel = group(label, record(kind)?.name ?? "Choose later");
      choice(
        panel,
        kind,
        label,
        rows.filter((r) => r.kind === kind),
      );
      const options = lineages[record(kind)?.id ?? ""];
      if (options) {
        el(panel, "h3", "Choose one lineage");
        choice(
          panel,
          "lineage",
          "Lineage",
          rows.filter((r) => options.includes(r.id)),
        );
      }
    }
    const scores = group(
      "Ability scores",
      abilities.map((k) => draft.scores[k]).join(" / "),
    );
    el(
      scores,
      "small",
      "Enter final scores, including background adjustments.",
    );
    if (casting?.Primary)
      button(scores, "Suggest scores for " + klass?.name, () => {
        const priority = [
          ...new Set([
            ...casting.Primary.toLowerCase().split(", "),
            "con",
            "dex",
            ...abilities,
          ]),
        ].filter((k) => abilities.includes(k));
        priority.forEach(
          (k, i) => (draft.scores[k] = [15, 14, 13, 12, 10, 8][i]),
        );
        delete draft.hp;
        delete draft.rolls;
        redraw();
      });
    const grid = el(scores, "div", "", "scoreGrid");
    for (const k of abilities)
      number(grid, k.toUpperCase(), draft.scores[k], 30, (v) => {
        draft.scores[k] = v;
        delete draft.hp;
        delete draft.rolls;
      });
    const health = group(
      "Hit points",
      oldLevel ? oldMax + " → " + hp + " max" : hp + " max",
    );
    number(health, "Maximum HP", hp, 99999, (v) => {
      draft.hp = v;
      delete draft.rolls;
    });
    el(
      health,
      "small",
      oldLevel
        ? "Current damage is preserved. Adjust for house rules or changes to earlier levels."
        : "First level uses the full hit die and Constitution.",
    );
    const gained = Math.max(0, level - Math.max(oldLevel, 1));
    if (draft.rolls) {
      const calc = el(health, "div", "", "hpBreakdown");
      el(calc, "strong", "Maximum HP · " + hp);
      el(
        calc,
        "div",
        oldLevel
          ? "Previous maximum · " + oldMax
          : "Level 1 · " + die + " + CON (" + con + ")",
      );
      draft.rolls.forEach((v, i) =>
        el(
          calc,
          "div",
          "Level " +
            (Math.max(oldLevel, 1) + 1 + i) +
            " · d" +
            die +
            " rolled " +
            v +
            " + CON (" +
            con +
            ") = " +
            Math.max(1, v + con),
        ),
      );
    }
    if (gained) {
      button(health, "Roll " + gained + "d" + die, () => {
        const values = roll(gained + "d" + die).values;
        draft.rolls = values;
        draft.hp =
          (oldLevel ? oldMax : Math.max(1, die + con)) +
          values.reduce((s, n) => s + Math.max(1, n + con), 0);
        redraw();
      });
      button(health, "Use average", () => {
        delete draft.hp;
        delete draft.rolls;
        redraw();
      });
    }
    if (plan.length) {
      const remaining = plan.reduce((s, c) => s + c.count - c.valid.length, 0);
      const training = group(
        "Training",
        remaining ? remaining + " choices left" : "Complete",
      );
      for (const c of plan) {
        el(training, "strong", c.id + " · " + c.valid.length + "/" + c.count);
        const unavailable = c.options.filter((o) => !c.eligible.includes(o));
        for (const o of new Set([...c.eligible, ...c.selected])) {
          const on = c.selected.includes(o);
          const input = checkbox(
            training,
            o +
              (c.eligible.includes(o)
                ? ""
                : " · overlap or missing prerequisite"),
            on,
            (v) => {
              toggle((draft.picks[c.id] ??= []), o, v);
              redraw();
            },
          );
          input.disabled = !on && c.valid.length >= c.count;
        }
        if (unavailable.length)
          el(
            training,
            "small",
            (c.mode === "expertise"
              ? "Requires proficiency · "
              : "Already trained · ") + unavailable.join(", "),
          );
      }
    }
    const known = parts.filter((c) => c.type === "five.spell");
    const prepared =
      known.filter(
        (c) =>
          c.entry.values["local.prepared"] &&
          Number(c.properties[key("level")]) > 0,
      ).length + draft.prepared.length;
    const tricks =
      draft.book.filter((id) => Number(index.get(id)?.fields.level) === 0)
        .length +
      known.filter((c) => Number(c.properties[key("level")]) === 0).length;
    const bookCount = known.length + draft.book.length - tricks;
    const maxRank = caps.reduce((m, n, i) => (n ? i + 1 : m), 0);
    const bookLimit = single
      ? spellPicks(
          klass,
          level,
          oldLevel,
          known.filter((c) => Number(c.properties[key("level")]) > 0).length,
        )
      : undefined;
    const limited = single && !allSpells;
    const prepFull =
      limited && maxPrepared !== undefined && prepared >= maxPrepared;
    const eligibleFeat = (r: Record5) =>
      featAvailable(
        r,
        total,
        rules.granted.some((g) => g.name === "Fighting Style"),
      );
    function picker(
      name: string,
      pool: Record5[],
      list: string[],
      spell = false,
    ) {
      const host = group(
        name,
        list.length
          ? list
              .map((id) => index.get(id)?.name)
              .slice(0, 2)
              .join(", ") + (list.length > 2 ? " +" + (list.length - 2) : "")
          : "Optional",
      );
      if (pool === items) {
        const offers = [klass, record("background")].filter(Boolean);
        for (const source of offers) {
          const gear = source?.tables?.["Starting equipment"]?.filter(
            (r) => r.Type === "linked" && index.has(prefix + r.Item),
          );
          if (!gear?.length) continue;
          const kit = el(host, "details");
          kit.open = draft.open.includes(source!.name + " gear");
          kit.ontoggle = () => {
            if (kit.isConnected)
              toggle(draft.open, source!.name + " gear", kit.open);
          };
          el(kit, "summary", source!.name + " · Suggested equipment");
          el(
            kit,
            "small",
            "Choose individual items. Review quantities, alternatives and missing packs in the rule.",
          );
          function take(row: Record<string, string>) {
            const id = prefix + row.Item;
            if (!list.includes(id)) {
              list.push(id);
              (draft.quantities ??= {})[id] = Number(row.Count) || 1;
            }
          }
          button(kit, "Add suggested items", () => {
            gear.forEach(take);
            redraw();
          });
          for (const row of gear) {
            const id = prefix + row.Item,
              item = index.get(id)!;
            checkbox(
              kit,
              item.name +
                (Number(row.Count) > 1 ? " × " + row.Count + " suggested" : ""),
              list.includes(id),
              (v) => {
                if (v) take(row);
                else toggle(list, id, false);
                redraw();
              },
            );
          }
        }
      }
      const catalog = el(host, "div", "", "catalogSearch");
      const filter = el(catalog, "input");
      filter.type = "search";
      filter.placeholder = "Search " + name.toLowerCase();
      filter.ariaLabel = filter.placeholder;
      filter.value = search[name] ?? "";
      if (spell) {
        checkbox(
          host,
          "House rules · Allow other classes, levels and extra picks",
          allSpells,
          (v) => {
            allSpells = v;
            redraw();
          },
        );
        if (single && maxRank) {
          el(
            host,
            "p",
            "Choose cantrips separately. " +
              (bookLimit
                ? "Learn spells for your book, then mark the ones you want ready to cast."
                : "Mark the spells you want ready to cast."),
          );
          const counts = el(host, "div", "", "spellCounts");
          for (const [label, n, max] of [
            ["Cantrips", tricks, cantrips],
            ["In book", bookCount, bookLimit],
            ["Prepared", prepared, maxPrepared],
          ] as const) {
            if (max !== undefined)
              el(
                counts,
                "strong",
                label + " · " + n + " / " + max,
                n === max ? "complete" : "",
              );
          }
          el(
            host,
            "small",
            "Showing " +
              (allSpells
                ? "all spells"
                : klass?.name + " spells through level " + maxRank) +
              ". Cantrips need no preparation.",
          );
        }
      }
      if (name === "Feats") {
        checkbox(
          host,
          "House rules · Show all feats",
          !!draft.allFeats,
          (v) => {
            draft.allFeats = v;
            redraw();
          },
        );
        el(
          host,
          "small",
          "Your background already includes its feat. General feats start at level 4 and Epic Boons at 19. Fighting Styles require the class feature.",
        );
      }
      if (spell) {
        const learned = parts.filter((c) => c.type === "five.spell");
        if (learned.length)
          el(
            host,
            "small",
            "Already in spellbook · " +
              learned.map((c) => c.title).join(", ") +
              ". Edit existing preparations on the sheet.",
          );
      }
      if (list.length && !spell)
        el(
          host,
          "h3",
          pool === items ? "Your equipment" : "Selected " + name.toLowerCase(),
        );
      const chosen = el(host, "div", "", "chosen");
      let lastHeading = "";
      const ordered = spell
        ? [...list].sort(
            (a, b) =>
              Number(index.get(a)?.fields.level) -
              Number(index.get(b)?.fields.level),
          )
        : list;
      for (const id of ordered) {
        const r = index.get(id);
        if (!r) continue;
        if (spell && category(r) !== lastHeading) {
          lastHeading = category(r);
          el(
            chosen,
            "h3",
            lastHeading === "Cantrip" ? "Cantrips" : lastHeading + " spells",
          );
        }
        const row = el(chosen, "div", "", "guideLine");
        button(row, r.name, () => info(r));
        if (pool === items) {
          const from = [klass, record("background")].find((source) =>
            source?.tables?.["Starting equipment"]?.some(
              (x) => x.Item === r.id,
            ),
          );
          if (from) el(row, "small", from.name);
          const qty = el(row, "input");
          qty.type = "number";
          qty.min = "1";
          qty.max = "999";
          qty.ariaLabel = r.name + " quantity";
          qty.value = String(draft.quantities?.[id] ?? 1);
          qty.onchange = () => {
            (draft.quantities ??= {})[id] = Math.min(
              999,
              Math.max(1, Math.trunc(+qty.value) || 1),
            );
            qty.value = String(draft.quantities[id]);
            save();
          };
        }
        button(row, "Remove", () => {
          toggle(list, id, false);
          toggle(draft.prepared, id, false);
          redraw();
        });
        if (spell && Number(r.fields.level) > 0)
          checkbox(row, "Prepared", draft.prepared.includes(id), (v) => {
            toggle(draft.prepared, id, v);
            redraw();
          }).disabled = prepFull && !draft.prepared.includes(id);
      }
      const browse = button(host, "Browse " + name.toLowerCase(), () => {
        browsing.add(name);
        redraw();
        steps
          .querySelector<HTMLInputElement>(
            'input[placeholder="' + filter.placeholder + '"]',
          )
          ?.focus();
      });
      if (spell) {
        const granted = rules.granted.filter((g) => g.kind === "spell");
        if (granted.length)
          el(
            host,
            "small",
            "From other features · " +
              granted.map((g) => g.name).join(", ") +
              ". These do not use your picks.",
          );
        el(host, "h3", "Choose spells");
      }
      host.append(catalog);
      if (spell) browse.hidden = true;
      if (!spell && !browsing.has(name)) {
        catalog.hidden = true;
        return;
      }
      browse.textContent = "Close catalog";
      browse.onclick = () => {
        browsing.delete(name);
        redraw();
      };
      const available = pool.filter((r) => {
        if (
          name === "Feats" &&
          !draft.allFeats &&
          (!eligibleFeat(r) || rules.granted.some((g) => g.id === r.id))
        )
          return false;
        if (!spell || allSpells) return true;
        if (rules.granted.some((g) => g.id === r.id)) return false;
        return (
          !single ||
          !maxRank ||
          (Number(r.fields.level) <= maxRank &&
            String(r.fields.classes).split(", ").includes(klass!.name))
        );
      });
      const type = categories(
        catalog,
        available.map(category),
        filters[name] ?? "",
        (v) => {
          filters[name] = v;
          refresh();
        },
      );
      if (type.selectedIndex < 0) type.selectedIndex = 0;
      const results = el(host, "div", "", "guideResults");
      function refresh() {
        results.replaceChildren();
        const matchName = searchIndex(filter.value, w);
        const matches = available.filter(
          (r) =>
            (!type.value || type.value === category(r)) &&
            matchName(r.name) >= 0 &&
            !list.includes(prefix + r.id) &&
            (pool === items || !parts.some((c) => c.record?.id === r.id)),
        );
        if (!matches.length) el(results, "small", "No matching choices.");
        let limit = 30;
        function render(start: number) {
          for (const r of matches.slice(start, limit)) {
            const row = el(results, "div", "", "guideLine");
            button(
              row,
              (spell
                ? (Number(r.fields.level) ? "L" + r.fields.level : "Cantrip") +
                  " · "
                : "") + r.name,
              () => info(r),
            );
            const add = button(row, "Add", () => {
              list.push(prefix + r.id);
              if (
                spell &&
                Number(r.fields.level) > 0 &&
                !bookLimit &&
                !prepFull
              )
                draft.prepared.push(prefix + r.id);
              redraw();
            });
            add.ariaLabel = "Add " + r.name;
            if (
              spell &&
              limited &&
              (Number(r.fields.level) === 0
                ? cantrips !== undefined && tricks >= cantrips
                : bookLimit !== undefined && bookCount >= bookLimit)
            ) {
              add.disabled = true;
              add.textContent = "Full";
              add.title = "Remove a selection or enable house rules";
            }
          }
          if (matches.length > limit) {
            const more = button(results, "Show more", () => {
              more.remove();
              limit += 30;
              render(limit - 30);
            });
          }
        }
        render(0);
      }
      filter.oninput = () => {
        search[name] = filter.value;
        refresh();
      };
      refresh();
    }
    picker("Equipment", items, draft.items);
    picker(
      "Feats",
      rows.filter((r) => r.kind === "feat" && selectable(r)),
      draft.feats,
    );
    if (
      caps.some(Boolean) ||
      draft.book.length ||
      !single ||
      parts.some((c) => c.type === "five.spell") ||
      allSpells
    ) {
      picker("Spellbook", spells, draft.book, true);
    } else
      button(jumps, "Add spells from another source", () => {
        allSpells = true;
        draft.tab = "Spellbook";
        redraw();
      });
    if (single && caps.some(Boolean)) {
      const resources = group("Spell slots", caps.filter(Boolean).join(" / "));
      checkbox(
        resources,
        "Apply class limits and preserve spent slots",
        draft.autoSlots,
        (v) => {
          draft.autoSlots = v;
          redraw();
        },
      );
      const current = prior ? slots(prior).counts : [];
      for (const [i, n] of caps.entries())
        if (n || current[i]?.[1])
          el(
            resources,
            "small",
            "Level " + (i + 1) + " · " + (current[i]?.[1] ?? 0) + " → " + n,
          );
    }
    const identity = group("Identity", draft.name || "Adventurer");
    const name = el(el(identity, "label", "Character name"), "input");
    name.maxLength = 250;
    name.value = draft.name;
    name.oninput = () => {
      draft.name = name.value;
      title.textContent = draft.name || "Adventurer";
      identity.parentElement!.querySelector("summary span")!.textContent =
        title.textContent;
      save();
    };
    const art = button(preview, "Edit portrait & token", () =>
      pictures(
        w,
        page,
        (art) => {
          draft.art = art;
          redraw();
        },
        draft.art,
      ),
    );
    art.className = "portraitButton";
    const src = draft.art?.Portrait ?? (page ? portrait(w, page) : "");
    if (src) {
      const img = el(art, "img");
      img.src = url(src);
      img.alt = "Portrait";
      art.prepend(img);
    }
    art.oncontextmenu = (e) => {
      e.preventDefault();
      art.click();
    };
    button(identity, "Edit portrait & token", () => art.click());

    const title = el(preview, "h2", draft.name || "Adventurer");
    el(
      preview,
      "p",
      [
        record("lineage")?.name ?? record("race")?.name,
        klass?.name,
        validSub ? record("subclass")?.name : null,
        record("background")?.name,
      ]
        .filter(Boolean)
        .join(" · "),
    );
    const stats = el(preview, "div", "", "guideStats");
    const stat = (name: string, v: string | number) => {
      const card = el(stats, "div");
      el(card, "small", name);
      el(card, "strong", String(v));
    };
    stat("Level", total);
    stat("Max HP", hp);
    stat("Proficiency", "+" + proficiency(total));
    if (casting?.Casting) {
      const bonus =
        proficiency(total) + modifier(draft.scores[casting.Casting]);
      stat("Spell DC", 8 + bonus);
      stat("Spell attack", (bonus >= 0 ? "+" : "") + bonus);
    }
    if (prior)
      el(
        preview,
        "small",
        "Existing inventory, spells and notes stay on the sheet.",
      );
    const actions = [
      ...draft.prepared,
      ...draft.book.filter((id) => Number(index.get(id)?.fields.level) === 0),
      ...draft.items.filter((id) => index.get(id)?.kind === "weapon"),
    ];
    if (actions.length) {
      const actionList = el(preview, "details", "", "previewFeatures");
      el(actionList, "summary", "Spells & weapons · " + actions.length);
      for (const id of actions) {
        const r = index.get(id);
        if (r)
          button(
            actionList,
            r.name + (r.kind === "weapon" ? " · equip to use" : ""),
            () => info(r),
          );
      }
    }
    if (rules.granted.length) {
      const features = el(preview, "details", "", "previewFeatures");
      el(features, "summary", "Features · " + rules.granted.length);
      for (const r of rules.granted) button(features, r.name, () => info(r));
    }
    const review = group("Review", "");
    const notes = [...new Set(rules.warnings)];
    if (!klass) notes.push("Choose your starting class.");
    if (canSub && !validSub) notes.push("Choose your subclass.");
    if (draft.roles.subclass && !validSub)
      notes.push(
        "The previous subclass no longer applies. Saving removes its link.",
      );
    for (const c of plan)
      if (c.valid.length < c.count || c.valid.length !== c.selected.length)
        notes.push(
          c.id + " · " + c.valid.length + " of " + c.count + " eligible.",
        );
    if (bookLimit && bookCount > bookLimit)
      notes.push(
        "Spellbook · " +
          bookCount +
          " of " +
          bookLimit +
          " leveled spells. Check house rules.",
      );
    if (bookLimit && bookCount < bookLimit)
      notes.push(
        "Spellbook · Choose " +
          (bookLimit - bookCount) +
          " more leveled spells.",
      );
    if (
      !draft.allFeats &&
      draft.feats.some((id) => index.has(id) && !eligibleFeat(index.get(id)!))
    )
      notes.push("Review feats after changing class or level.");
    if (maxPrepared && prepared !== maxPrepared)
      notes.push("Prepared spells · " + prepared + " of " + maxPrepared + ".");
    if (cantrips && tricks !== cantrips)
      notes.push("Cantrips · " + tricks + " of " + cantrips + ".");
    const highest = caps.reduce((m, n, i) => (n ? i + 1 : m), 0);
    for (const id of draft.book) {
      const spell = index.get(id);
      if (
        single &&
        spell &&
        (!String(spell.fields.classes)
          .split(", ")
          .includes(klass?.name ?? "") ||
          Number(spell.fields.level) > highest)
      )
        notes.push(
          spell.name +
            " is outside the current class or level. Keep it for a house rule or remove it.",
        );
    }
    if (!record("race")) notes.push("Species undecided.");
    if (!record("background")) notes.push("Background undecided.");
    for (const row of klass?.tables?.["Ability improvements"] ?? [])
      if (+row.Level > oldLevel && +row.Level <= level)
        notes.push(
          "Level " +
            row.Level +
            " · " +
            row.Name +
            ". Apply your choice under Ability scores or Feats.",
        );
    if (oldLevel && level < oldLevel)
      notes.push(
        "Level decreased. Check maximum HP and existing spell preparations.",
      );
    if (!single) notes.push("Review multiclass requirements and spell slots.");
    groups.get("Review")!.querySelector("summary span")!.textContent =
      notes.length ? notes.length + " to review" : "Ready";
    for (const line of notes) {
      const target = /eligible/i.test(line)
        ? "Training"
        : /lineage/i.test(line)
          ? "Species"
          : /feat/i.test(line)
            ? "Feats"
            : /class/i.test(line)
              ? "Class"
              : /species|gnom/i.test(line)
                ? "Species"
                : /background/i.test(line)
                  ? "Background"
                  : /spell|cantrip/i.test(line)
                    ? "Spellbook"
                    : undefined;
      const detail = target && groups.get(target);
      if (detail)
        button(review, line + " →", () => {
          if (target) activate(target);
        });
      else el(review, "p", line);
    }
    if (rules.granted.length) el(review, "h3", "What you gained");
    for (const r of rules.granted)
      button(
        review,
        r.name + " · " + [...(rules.origins.get(r.id) ?? [])].join(", "),
        () => info(r),
      );

    if (!notes.length) el(review, "p", "No outstanding guided choices.");
    el(
      review,
      "small",
      "Review feats, equipment, ability improvements and special rules at the table. You can finish with open choices.",
    );
    if (notes.length)
      button(preview, "Review " + notes.length + " notes", () => {
        activate("Review");
      });
    steps
      .querySelectorAll<HTMLElement>(".guideResults")
      .forEach((node, i) => (node.scrollTop = savedResults[i] ?? 0));
    activate(draft.tab ?? "Class", false);
    steps.scrollTop = scroll;
  }
  function redraw() {
    save();
    draw();
  }
  function submit() {
    const { level, total, klass, hp, oldMax, single, caps, validSub } =
      compute();
    if (!klass) {
      error.textContent = "Choose a class first.";
      activate("Class");
      return;
    }
    if (
      total > 20 ||
      (draft.extra === draft.roles.class && draft.extra) ||
      classes.slice(1).some((c) => c.record?.id === klass.id)
    ) {
      error.textContent = "Choose distinct classes totaling at most 20 levels.";
      return;
    }
    if (
      (page &&
        (w.pages.get(page.id) !== page ||
          page.revision !== initial.revision ||
          !w.editable(page))) ||
      !w.enabled("five.revised")
    ) {
      error.textContent =
        "The character or permissions changed. Reopen to review.";
      return;
    }
    if (
      page &&
      kinds.some((k) => {
        const e = existing(k)?.entry;
        return (
          e?.instance &&
          (draft.roles[k] !== e.source || (k === "subclass" && !validSub))
        );
      })
    ) {
      error.textContent =
        "This would replace a customized instance. Change its link in Notebook first.";
      return;
    }
    const dest =
      page ??
      w.create(
        "five.pc",
        draft.name.trim() || "Adventurer",
        w.list.find(
          (x) =>
            w.editable(x) && isType(x.database?.defaultType ?? "", "core.pc"),
        )?.id ??
          w.scope ??
          null,
      );
    const data = readSheet(w, dest),
      db = dest.database!;
    data.title = draft.name.trim() || dest.title;
    for (const k of abilities) data.properties[key(k)] = draft.scores[k];
    if (!oldLevel || draft.hp !== undefined || oldLevel !== level) {
      data.properties[key("max")] = hp;
      const before = Number(data.properties[key("hp")]);
      data.properties[key("hp")] = oldLevel
        ? Math.max(0, Math.min(hp, before + hp - oldMax))
        : hp;
    }
    if (!page)
      data.properties[key("speed")] = Number(
        record("lineage")?.id === "origins24.phbsptWoodElfLin"
          ? 35
          : (record("race")?.fields.speed ?? 30),
      );
    if (draft.autoSlots && single && caps.some(Boolean)) applySlots(data, caps);
    writeSheet(w, dest, data);
    if (draft.art) savePictures(w, dest, draft.art);
    writePicks(w.docs.get(dest.id)!, draft.picks);
    for (const k of kinds) {
      const old = existing(k)?.entry,
        source = k === "subclass" && !validSub ? "" : draft.roles[k];
      if (old && !source) {
        db.entries = db.entries!.filter((e) => e.id !== old.id);
        continue;
      }
      const entry = old ?? (source ? addMember(w, db, source) : undefined);
      if (!entry) continue;
      if (old && source !== old.source) {
        delete old.instance;
        old.source = source;
        if (db.defaultKind === "instance") convert(w, old);
      }
      if (k === "class") entry.values["local.level"] = level;
    }
    classes
      .slice(1)
      .forEach((c, i) => (c.entry.values["local.level"] = draft.levels[i + 1]));
    if (draft.extra)
      addMember(w, db, draft.extra, { "local.level": draft.extraLevel });
    for (const id of draft.items)
      addMember(w, db, id, { "local.quantity": draft.quantities?.[id] ?? 1 });
    for (const id of draft.feats) addMember(w, db, id);
    for (const id of draft.book)
      addMember(w, db, id, {
        "local.prepared":
          draft.prepared.includes(id) || !Number(index.get(id)?.fields.level),
      });
    if (!onboard) w.commit(dest);
    clear();
    dialog.close();
    show(dest);
  }
  button(footer, "Discard", () => {
    clear();
    dialog.close();
  });
  button(footer, "Save draft & close", () => {
    if (save()) dialog.close();
  });
  button(footer, page ? "Save changes" : "Create character", submit).className =
    "accent";
  draw();
}
