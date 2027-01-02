import { characterGuide } from "./characterGuide";
import { distribute } from "./packages/vtm";
import {
  clanRules,
  predatorRules,
  disciplineRules,
} from "./packages/vtmReferences";
import { type Fields, type Page, types, block } from "./packages/registry";
import { Workspace } from "./storage";
import { readSheet, writeSheet } from "./sections";
import { collections, registerEntries, type Entry } from "./library";
import { face } from "./identity";
import { editArtwork } from "./artworkUI";
import { rollAudience, submitV5 } from "./chat";
import {
  attributes,
  skills,
  clans,
  disciplines,
  identity,
  details,
  state,
  key,
  dots,
  tracks,
  allocation,
  patterns,
  attributePattern,
  creationErrors,
  pool,
  v5,
  vampire,
  type Test,
} from "./packages/vtm";
import "./vtm.css";

function el<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  text = "",
  cls = "",
) {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  parent.append(e);
  return e;
}
function button(host: HTMLElement, label: string, click: () => void) {
  const b = el(host, "button", label);
  b.type = "button";
  b.onclick = click;
  return b;
}
function dialog(title: string) {
  const d = el(document.body, "dialog", "", "v5");
  d.ariaLabel = title;
  const header = el(d, "div", "", "v5head");
  const heading = el(header, "div");
  el(heading, "small", "VAMPIRE  /  V5");
  el(heading, "h2", title);
  button(header, "Close", () => d.close());
  const body = el(d, "div", "", "v5body");
  const foot = el(d, "div", "", "v5foot");
  d.addEventListener("close", () => d.remove());
  d.showModal();
  return { d, header, body, foot };
}
function input(
  host: HTMLElement,
  label: string,
  value: string,
  update: (v: string) => void,
  options?: string[],
) {
  const wrap = el(host, "label", label);
  const control = options ? el(wrap, "select") : el(wrap, "input");
  if (options && control instanceof HTMLSelectElement)
    for (const o of options) control.add(new Option(o || "None", o));
  control.value = value;
  control.ariaLabel = label;
  control.oninput = () => update(control.value);
  return control;
}
function numberField(
  host: HTMLElement,
  label: string,
  n: number,
  min: number,
  max: number,
  update: (v: number) => void,
) {
  const i = input(host, label, String(n), () => {}) as HTMLInputElement;
  i.type = "number";
  i.min = String(min);
  i.max = String(max);
  i.required = true;
  i.onchange = () => {
    if (!i.checkValidity()) {
      i.reportValidity();
      i.value = String(n);
      return;
    }
    n = i.valueAsNumber;
    update(n);
  };
  return i;
}
function textFields(
  parent: HTMLElement,
  f: Fields,
  names: string[],
  change: () => void,
) {
  const grid = el(parent, "div", "", "v5grid");
  for (const name of names)
    input(grid, name, String(f[key(name)] ?? ""), (value) => {
      f[key(name)] = value;
      change();
    });
}
function dotGrid(
  parent: HTMLElement,
  f: Fields,
  names: string[],
  max: number,
  change: () => void,
  min = 0,
  locked = false,
) {
  const grid = el(parent, "div", "", "v5grid");
  for (const name of names) {
    const row = el(grid, "div", "", "v5dots");
    el(row, "span", name);
    const buttons = el(row, "span");
    function paint() {
      Array.from(buttons.children).forEach((b, i) =>
        b.setAttribute("aria-pressed", String(i < dots(f, name))),
      );
      buttons.ariaLabel = name + " " + dots(f, name);
    }
    for (let n = 1; n <= max; n++) {
      const b = button(buttons, "", () => {
        f[key(name)] = dots(f, name) === n ? Math.max(min, n - 1) : n;
        paint();
        change();
      });
      b.disabled = locked;
      b.ariaLabel = name + " " + n;
      b.title = name + " · " + n;
    }
    paint();
  }
}
function summary(f: Fields) {
  const t = tracks(f);
  return (
    "Health " +
    t.Health +
    "  ·  Willpower " +
    t.Willpower +
    "  ·  Hunger " +
    dots(f, "Hunger") +
    "  ·  Humanity " +
    dots(f, "Humanity")
  );
}

export function buildVampire(
  w: Workspace,
  show: (p: Page) => void,
  initial = "",
  joining?: string,
) {
  if (!w.referee || w.preview || !w.enabled(v5)) return;
  let step = 0,
    name = initial,
    style = "Balanced";
  let f: Fields = Object.fromEntries(
    Object.entries(state).map(([k, v]) => [key(k), v]),
  );
  for (const n of attributes) f[key(n)] = 1;
  f[key("Generation")] = "13";
  const stages = [
    "Identity",
    "Attributes",
    "Skills",
    "Disciplines",
    "Chronicle",
    "Review",
  ];
  const current = () => ({ step, name, style, f });
  const {
    reviewLink,
    dialog: d,
    preview,
    footer: foot,
    error: status,
    group,
    activate,
    save,
    restore,
    clear,
  } = characterGuide(
    "Build a vampire",
    "Build a vampire",
    "gummer.build.v5." + (joining ?? [w.user, w.scope, initial].join(".")),
    current,
    (label) => {
      step = stages.indexOf(label);
      draw();
    },
  );
  const draft = restore(
    (x) => !!stages[x.step] && Object.hasOwn(patterns, x.style) && !!x.f,
  );
  if (draft) ({ step, name, style, f } = draft);
  const panels = stages.map((label) => group(label, ""));
  for (const panel of panels) panel.classList.add("v5build");
  d.oncancel = (e) => {
    if (!save()) e.preventDefault();
  };
  const back = button(foot, "Back", () => activate(stages[step - 1]));
  const next = button(foot, "Next", () => {
    if (step < 5) {
      activate(stages[step + 1]);
      return;
    }
    if (
      !name.trim() ||
      creationErrors(f, style).length ||
      !w.referee ||
      !w.enabled(v5) ||
      w.preview
    )
      return;
    const parent = w.list.find(
      (p) => p.database?.defaultType === "core.pc" && w.editable(p),
    );
    const p = w.create(vampire, name.trim(), parent?.id ?? w.scope ?? null);
    const data = readSheet(w, p);
    Object.assign(data.properties, f);
    writeSheet(w, p, data);
    if (!joining) w.commit(p);
    clear();
    d.close();
    show(p);
  });
  next.className = "accent";
  function draw() {
    const body = panels[step];
    body.replaceChildren();

    back.disabled = !step;
    next.textContent = step === 5 ? "Create vampire" : "Next";
    const clan = String(f[key("Clan")] ?? "");
    function update() {
      const errors = creationErrors(f, style);
      if (!clan || !name.trim()) errors.unshift("Identity");
      next.disabled = step === 5 && !!errors.length;
      status.textContent = errors.length
        ? errors.length + " steps to review"
        : "Ready";
      preview.replaceChildren();
      el(preview, "h2", name || "New vampire");
      el(preview, "strong", clan || "Choose a clan");
      el(preview, "p", summary(f));
      const issues: Record<string, string> = {
        Identity: [
          !name.trim() ? "Enter a name" : "",
          !clan ? "Choose a clan" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        Disciplines: "Set one Discipline to 2, another to 1 and the rest to 0.",
      };
      for (const [title, names, pattern] of [
        ["Attributes", attributes, attributePattern],
        ["Skills", skills, patterns[style]],
      ] as const) {
        const left = allocation(f, names, pattern);
        issues[title] = left
          .map((n, i) =>
            n === 0
              ? ""
              : (n > 0 ? "Need " : "Remove ") +
                Math.abs(n) +
                " at rating " +
                (i + 1),
          )
          .filter(Boolean)
          .join(" · ");
      }
      if (errors.length) el(preview, "h3", "Finish your character");
      for (const label of errors) {
        const hint = issues[label];
        reviewLink(preview, label, label + " · " + hint);
      }
      if (step > 0 && step <= 3)
        counter.textContent =
          issues[stages[step]] && errors.includes(stages[step])
            ? issues[stages[step]]
            : "Allocation complete";
      if (clan) button(preview, "About " + clan, () => reference(clan));
      button(preview, "Creation rules", () => reference("Building a vampire"));
    }
    const counter = el(body, "strong", "", "v5count");
    function suggest(names: string[], pattern: number[]) {
      const old = { ...f };
      const action = button(body, "Suggest ratings", () => {
        Object.assign(f, distribute(f, names, pattern));
        draw();
        button(panels[step], "Undo suggestion", () => {
          for (const n of names) f[key(n)] = old[key(n)] ?? 0;
          draw();
        }).className = "undoRatings";
      });
      action.className = "suggestRatings";
    }
    if (step === 0) {
      el(
        body,
        "p",
        "Start with a full-blooded vampire. Use the sheet after creation for experience, predator bonuses and chronicle adjustments.",
      );
      const grid = el(body, "div", "", "v5grid");
      const title = input(grid, "Character name", name, (v) => {
        name = v;
        update();
      }) as HTMLInputElement;
      title.maxLength = 60;
      input(
        grid,
        "Clan",
        clan,
        (v) => {
          f[key("Clan")] = v;
          for (const n of disciplines)
            if (!clans[v]?.includes(n)) f[key(n)] = 0;
          draw();
        },
        ["", ...Object.keys(clans)],
      );
      if (clan) el(body, "p", clanRules[clan]);
      const feeding = String(f[key("Predator type")] ?? "");
      const options = el(body, "div", "", "v5grid");
      input(
        options,
        "Generation",
        String(f[key("Generation")]),
        (v) => {
          f[key("Generation")] = v;
          update();
        },
        Array.from({ length: 10 }, (_, i) => String(i + 4)),
      );
      input(
        options,
        "Predator type",
        feeding,
        (v) => {
          f[key("Predator type")] = v;
          draw();
        },
        ["", ...Object.keys(predatorRules)],
      );
      if (feeding)
        el(
          body,
          "p",
          predatorRules[feeding] + " Record bonuses and costs under Chronicle.",
        );
      for (const [n, hint] of Object.entries({
        Concept: "Who were you before the Embrace?",
        Sire: "Who turned you into a vampire?",
        Ambition: "Your long-term goal",
        Desire: "What do you want tonight?",
      })) {
        const field = input(body, n, String(f[key(n)] ?? ""), (v) => {
          f[key(n)] = v;
          update();
        }) as HTMLInputElement;
        field.placeholder = hint;
      }
      if (!name) title.focus();
    } else if (step === 1 || step === 2) {
      const attr = step === 1,
        names = attr ? attributes : skills;
      if (!attr)
        input(
          body,
          "Skill distribution",
          style,
          (v) => {
            style = v;
            draw();
          },
          Object.keys(patterns),
        );
      const pattern = attr ? attributePattern : patterns[style];
      el(
        body,
        "p",
        pattern.map((n, i) => n + " at rating " + (i + 1)).join(" · ") +
          (attr ? "." : ". Leave the rest at zero."),
      );
      el(
        body,
        "small",
        "Click the last filled dot to lower a rating. Suggest ratings keeps your highest choices first and breaks ties in sheet order.",
      );
      suggest(names, pattern);
      const groups = ["Physical", "Social", "Mental"];
      const size = names.length / 3;
      groups.forEach((group, i) => {
        el(body, "h3", group);
        dotGrid(
          body,
          f,
          names.slice(i * size, (i + 1) * size),
          4,
          update,
          attr ? 1 : 0,
        );
      });
    } else if (step === 3) {
      if (!clan) el(body, "p", "Choose a clan under Identity first.");
      else {
        el(body, "h3", clan);
        el(
          body,
          "p",
          "Assign two dots to one Discipline and one to another. Choose one power per dot and record their names below.",
        );
        suggest(clans[clan], [1, 1]);
        dotGrid(body, f, clans[clan], 2, update);
        for (const n of clans[clan]) {
          const row = el(body, "p");
          el(row, "strong", n + " · ");
          row.append(disciplineRules[n]);
        }
        textFields(body, f, ["Powers"], update);
      }
    } else if (step === 4) {
      el(
        body,
        "p",
        "Record 7 dots of Advantages and 2 dots of Flaws. Pair each Conviction with a Touchstone. Add a free specialty plus one for each trained skill in Academics, Craft, Performance and Science.",
      );
      el(
        body,
        "p",
        "These entries are notes. Record predator bonuses and costs here, then apply them on the sheet after creation.",
      );
      textFields(
        body,
        f,
        details.filter((n) => n !== "Powers"),
        update,
      );
    } else {
      el(body, "h2", [name, clan].filter(Boolean).join(" · "));
      el(body, "strong", summary(f));
      for (const [label, names] of [
        ["Attributes", attributes],
        ["Skills", skills],
        ["Disciplines", disciplines],
      ] as const) {
        el(body, "h3", label);
        el(
          body,
          "p",
          names
            .filter((n) => dots(f, n))
            .map((n) => n + " " + dots(f, n))
            .join("  ·  ") || "None",
        );
      }
      el(body, "h3", "Manual choices");
      for (const n of [...identity, ...details])
        if (n !== "Clan") el(body, "p", n + " · " + (f[key(n)] || "—"));
    }
    update();
  }
  activate(stages[step], false);
}

function describe(
  caption: string,
  roll: { values: number[]; total: number },
  red: number,
) {
  const dice = roll.values.map((v, i) =>
    i >= roll.values.length - red ? "H" + v : v,
  );
  return (
    caption +
    " · " +
    dice.join(" ") +
    (caption.startsWith("Rouse check")
      ? ""
      : " · " + roll.total + (roll.total === 1 ? " success" : " successes"))
  );
}
types.get(vampire)!.sheet!.open = (w, page, refresh) => {
  const { d, body, header, foot } = dialog(page.title);
  let tab = "Play",
    first = "Dexterity",
    second = "Stealth",
    modifier = 0,
    difficulty = 2,
    last = "";
  const nav = el(header, "div", "", "v5tabs");
  const tabs = [
    "Play",
    "Attributes",
    "Skills",
    "Disciplines",
    "Identity",
    "Chronicle",
  ];
  const buttons = tabs.map((t) =>
    button(nav, t, () => {
      tab = t;
      draw();
    }),
  );
  const art = () => editArtwork(w, page, draw);
  header.prepend(
    face(w, {
      page,
      action: w.editable(page) ? art : undefined,
      title: "Portrait and token",
    }),
  );
  function draw() {
    const p = w.pages.get(page.id);
    if (!p || !w.enabled(v5)) {
      d.close();
      return;
    }
    page = p;
    const editable = w.editable(p) && !w.preview;
    const data = readSheet(w, p),
      f = data.properties;
    function save() {
      if (!w.editable(page) || !w.enabled(v5)) return;
      writeSheet(w, page, data);
      w.commit(page);
      info.textContent = summary(f);
    }
    buttons.forEach((b, i) =>
      b.setAttribute("aria-current", String(tab === tabs[i])),
    );
    body.replaceChildren();
    foot.replaceChildren();
    const info = el(foot, "strong", summary(f));
    button(foot, "V5 rules", () => reference());
    if (tab === "Play") {
      el(
        body,
        "h3",
        [f[key("Clan")], f[key("Concept")]].filter(Boolean).join(" · ") ||
          "Vampire",
      );
      if (editable) {
        const row = el(body, "div", "", "v5grid");
        input(
          row,
          "Attribute",
          first,
          (v) => {
            first = v;
            preview();
          },
          attributes,
        );
        input(
          row,
          "Second trait",
          second,
          (v) => {
            second = v;
            preview();
          },
          ["", ...skills, ...attributes, ...disciplines],
        );
        const mod = numberField(row, "Modifier", modifier, -20, 20, (v) => {
          modifier = v;
          preview();
        });
        const diff = numberField(row, "Difficulty", difficulty, 1, 30, (v) => {
          difficulty = v;
          preview();
        });
        const controls = el(body, "div", "", "v5actions");
        function test(kind: Test["kind"]): Test {
          return kind === "rouse"
            ? { kind }
            : { kind, first, second, modifier, difficulty };
        }
        function run(kind: Test["kind"]) {
          try {
            if (
              kind === "pool" &&
              (!mod.reportValidity() || !diff.reportValidity())
            )
              return;
            const result = submitV5(w, page, test(kind));
            last = result
              ? describe(result.caption, result.roll, result.hungerDice)
              : "Sent to chat · " + rollAudience();
            draw();
          } catch (e) {
            note.textContent = (e as Error).message;
          }
        }
        const roll = button(controls, "Roll", () => run("pool"));
        roll.className = "accent";
        const rouse = button(controls, "Rouse check", () => run("rouse"));
        rouse.disabled = dots(f, "Hunger") >= 5;
        el(controls, "small", "Chat · " + rollAudience());
        const note = el(body, "p", last);
        note.setAttribute("role", "status");
        function preview() {
          try {
            const t = test("pool");
            if (t.kind !== "pool") return;
            const stats = pool(f, t);
            roll.disabled = false;
            roll.textContent =
              "Roll " + stats.count + "d10 · " + stats.hunger + " Hunger";
            note.textContent = "";
          } catch (e) {
            roll.disabled = true;
            note.textContent = (e as Error).message;
          }
        }
        preview();
        if (last) note.textContent = last;
      }
      const grid = el(body, "div", "", "v5grid");
      for (const name of Object.keys(state)) {
        const max = name === "Hunger" ? 5 : name === "Experience" ? 9999 : 10;
        const control = numberField(grid, name, dots(f, name), 0, max, (n) => {
          f[key(name)] = n;
          save();
          draw();
        });
        control.disabled = !editable;
      }
    } else if (tab === "Identity" || tab === "Chronicle") {
      textFields(body, f, tab === "Identity" ? identity : details, () => {});
      for (const i of body.querySelectorAll("input")) {
        i.disabled = !editable;
        i.onchange = save;
      }
    } else {
      dotGrid(
        body,
        f,
        tab === "Skills"
          ? skills
          : tab === "Attributes"
            ? attributes
            : disciplines,
        5,
        save,
        tab === "Attributes" ? 1 : 0,
        !editable,
      );
    }
  }
  function receive(event: Event) {
    const result = (event as CustomEvent<import("./chat").Entry>).detail;
    if (result.actor !== page.id || !result.roll) return;
    last = describe(result.caption ?? "", result.roll, result.hungerDice ?? 0);
    draw();
  }
  window.addEventListener("v5-result", receive);
  window.addEventListener("property-update", draw);
  d.onclose = () => {
    window.removeEventListener("v5-result", receive);
    window.removeEventListener("property-update", draw);
    refresh();
  };
  draw();
};

const basics: Record<string, string> = {
  "Building a vampire":
    "Assign one Attribute at 4, three at 3, four at 2 and one at 1. Choose a Skill distribution. Split three starting Discipline dots 2 and 1 across two clan Disciplines. Choose a power for each dot. Record specialties, Advantages, Flaws and the effects of your feeding style separately.",
  "Skill distributions":
    "Balanced gives three 3s, five 2s and seven 1s. Specialist gives one 4, three 3s, three 2s and three 1s. Jack of all trades gives one 3, eight 2s and ten 1s. Unassigned skills start at zero.",
  "Hunger dice":
    "For an ordinary test, replace as many dice as the vampire’s Hunger, up to the size of the pool. Read the red dice as part of the pool. Willpower cannot reroll them. Rouse checks use their own die.",
  "Difficulty and successes":
    "Count one success for each d10 showing 6 or higher. Each pair of tens adds two more successes. Meet or exceed the difficulty to win. A pair on a winning roll gives a critical win.",
  "Messy critical":
    "A critical win with a ten on a Hunger die lets the Beast color the victory. Decide together what the vampire did to succeed and what it cost.",
  "Bestial failure":
    "If a test falls short of its difficulty and a Hunger die shows a one, resolve a bestial failure. A Hunger one on a successful roll has no such effect.",
  "Rouse check":
    "Roll one d10. On 6 or higher Hunger stays where it is. Otherwise increase Hunger by one. At Hunger 5 handle forced checks and frenzy with the Storyteller.",
  "Health and Willpower":
    "Base Health equals Stamina plus three. Base Willpower equals Resolve plus Composure. Track superficial and aggravated damage separately on each track. Apply bonuses, impairment and damage conversion manually.",
};
const rules: Record<string, string> = {
  ...basics,
  ...clanRules,
  ...disciplineRules,
  ...predatorRules,
};
function reference(selected = Object.keys(rules)[0]) {
  const { body } = dialog("V5 rules");
  function draw(title: string) {
    body.replaceChildren();
    input(body, "Reference", title, draw, Object.keys(rules));
    el(body, "h2", title);
    el(body, "p", rules[title]);
  }
  draw(selected);
}
function indexRules() {
  const source = new Workspace();
  source.preview = true;
  const groups = Object.entries({
    "V5 rules": basics,
    Clans: clanRules,
    Disciplines: disciplineRules,
    "Predator types": predatorRules,
  }).map(([group, records]) => {
    const db = source.create("core.database", group, null);
    const entries = new Map<string, Entry>();
    for (const [title, text] of Object.entries(records)) {
      const page = source.create("vtm.rule", title, db.id);
      source.docs.set(page.id, {
        type: "doc",
        content: [
          block("heading", "Description", { level: 2 }),
          block("paragraph", text),
        ],
      });
      entries.set(page.id, {
        id: "pkg:" + v5 + ":" + key(title),
        packageId: v5,
        title,
        typeId: page.typeId,
        group: db.title,
        preview: () => ({ page, workspace: source }),
        open: () => reference(title),
      });
    }
    db.database!.views[0].columns = ["type"];
    registerEntries([...entries.values()]);
    return {
      title: group,
      count: entries.size,
      open: () => reference(Object.keys(records)[0]),
      load: () => ({ source, db, entries }),
    };
  });
  collections.set(v5, { packageId: v5, title: "Vampire · V5", groups });
}
indexRules();
