import type { Workspace } from "./storage";
import { types, type Page } from "./packages/registry";
import {
  abilityDefinitions,
  grantCollection,
  abilityCollection,
  grant,
  supportsAbilities,
  diceText,
  parseDice,
} from "./packages/abilities";
import type { Activity } from "./packages/fiveActions";
import { table } from "./sections";
import { saveEntries } from "./entryUI";
import { confirmAction } from "./popup";
import "./abilityUI.css";

function element<K extends keyof HTMLElementTagNameMap>(
  host: HTMLElement,
  tag: K,
  text = "",
) {
  const e = document.createElement(tag);
  e.textContent = text;
  host.append(e);
  return e;
}
function button(host: HTMLElement, label: string, run: () => void) {
  const b = element(host, "button", label);
  b.type = "button";
  b.onclick = run;
  return b;
}
const selectors: Record<string, string[]> = {
  save: ["str", "dex", "con", "int", "wis", "cha"],
  ability: ["spell", "best", "str", "dex", "con", "int", "wis", "cha"],
  attack: ["melee", "ranged"],
  shape: [
    "cone",
    "sphere",
    "circle",
    "cube",
    "square",
    "line",
    "cylinder",
    "radius",
  ],
  onSave: ["half", "none"],
  origin: ["self", "touch"],
  units: ["ft", "mi", "m"],
};
export function abilityPanel(
  host: HTMLElement,
  w: Workspace,
  page: Page,
  preview = false,
) {
  if (!supportsAbilities(page) || !w.enabled("five.revised")) return;
  const doc = w.docs.get(page.id);
  if (
    !grantCollection(page) &&
    (page.database || (doc && table(doc, "Abilities")))
  )
    return;
  const editable = !preview && w.editable(page);
  if (!editable && !grantCollection(page)?.entries?.length) return;
  const panel = element(host, "section");
  panel.className = "abilityPanel";
  function save() {
    saveEntries(w, page);
  }
  function draw(openId?: string) {
    panel.replaceChildren();
    const header = element(panel, "header");
    element(header, "strong", "Abilities");
    if (editable) {
      const picker = element(header, "select");
      picker.setAttribute("aria-label", "Ability to add");
      for (const [key, def] of abilityDefinitions)
        picker.add(new Option(def.title, key));
      button(header, "Add ability", () => {
        const db = (page.database ??= abilityCollection());
        const added = grant(picker.value.slice("five.ability.".length));
        (db.entries ??= []).push(added);
        save();
        draw(added.id);
      });
    }
    const entries = grantCollection(page)?.entries ?? [];
    if (!entries.length)
      element(
        panel,
        "small",
        "Choose a package ability to configure it for this page.",
      );
    for (const row of entries) {
      const i = row.instance;
      if (!i) continue;
      const def = types
        .get(i.typeId)
        ?.instanceDefinitions?.get(i.semanticKey ?? "");
      if (!def) {
        element(panel, "small", "Unavailable ability");
        continue;
      }
      const v = i.properties,
        parts = v.parts as Activity["parts"];
      const details = element(panel, "details");
      details.open = row.id === openId;
      const summary = element(details, "summary");
      function describe() {
        summary.textContent = [
          i!.title,
          v.name !== page.title ? v.name : "",
          v.save ? String(v.save).toUpperCase() + " save" : "",
          v.shape
            ? [v.size ?? v.sizeFormula, v.units, v.shape]
                .filter(Boolean)
                .join(" ")
            : "",
          ...parts.map(diceText),
          v.manual ? "Manual" : "",
        ]
          .filter(Boolean)
          .join(" · ");
      }
      describe();
      const update = () => {
        describe();
        save();
      };
      element(details, "p", def.description);
      const grid = element(details, "div");
      const kind = i.semanticKey!.split(".").at(-1);
      const advanced = element(details, "details");
      element(advanced, "summary", "Additional fields");
      const more = element(advanced, "div");
      const main = [
        "name",
        "timing",
        "text",
        "cost",
        "recovery",
        "origin",
        "distance",
        "shape",
        "size",
        "units",
        "affects",
        "count",
        "manual",
        "ability",
        "useSpellRange",
        "sizeFormula",
        "attack",
        "extra",
        "flat",
        "save",
        "dc",
        "onSave",
      ];
      for (const field of def.fields) {
        const k = field.id;
        if (k === "parts") continue;
        const present =
          v[k] !== undefined && v[k] !== "" && v[k] !== false && v[k] !== 0;
        if (!editable && !present) continue;
        if (
          !present &&
          ((["attack", "extra", "flat"].includes(k) && kind !== "attack") ||
            (["dc", "save", "onSave"].includes(k) && kind !== "save") ||
            (["sizeFormula", "cost", "recovery"].includes(k) && !editable) ||
            (k === "useSpellRange" && page.typeId !== "five.spell"))
        )
          continue;
        if (k === "distance" && v.useSpellRange && page.typeId === "five.spell")
          continue;
        if (k === "manual" && def.defaults.manual) continue;
        if (
          !present &&
          !main.includes(k) &&
          ![
            "special",
            "width",
            "height",
            "angle",
            "multiple",
            "selfOnly",
          ].includes(k)
        )
          continue;
        const label = element(
          main.includes(k) &&
            ![
              "sizeFormula",
              "timing",
              "text",
              "cost",
              "recovery",
              "manual",
              "flat",
              "affects",
              "count",
              "useSpellRange",
            ].includes(k)
            ? grid
            : more,
          "label",
          field.label,
        );
        if (!editable) {
          element(label, "span", String(v[k]));
          continue;
        }
        const control = selectors[k]
          ? element(label, "select")
          : k === "text"
            ? element(label, "textarea")
            : element(label, "input");
        if (control instanceof HTMLSelectElement) {
          for (const option of new Set([
            "",
            ...selectors[k],
            String(v[k] ?? ""),
          ]))
            control.add(new Option(option || "—", option));
        } else if (control instanceof HTMLInputElement) {
          if (field.kind === "check") {
            control.type = "checkbox";
            control.checked = !!v[k];
          }
          if (field.kind === "number") {
            control.type = "number";
            control.step = "any";
          }
        }
        control.value = String(v[k] ?? "");
        control.onchange = () => {
          const value = control.value.trim();
          if (
            control instanceof HTMLInputElement &&
            control.type === "checkbox"
          )
            v[k] = control.checked;
          else if (
            field.kind === "number" ||
            (k === "dc" && value && !isNaN(+value))
          ) {
            if (value) v[k] = Number(value);
            else if (k === "extra") v[k] = 0;
            else delete v[k];
            if (k === "size" && value) delete v.sizeFormula;
          } else {
            v[k] = value;
            if (k === "sizeFormula" && value) delete v.size;
            if (k === "affects" || k === "count") {
              v.selfOnly = v.affects === "self";
              v.multiple = !!v.affects && v.count !== "1";
            }
          }
          update();
          if (["useSpellRange", "sizeFormula", "size"].includes(k))
            draw(row.id);
        };
      }
      if (!more.childElementCount) advanced.remove();
      for (const part of parts) {
        const roll = element(details, "div");
        if (!editable) {
          element(
            roll,
            "span",
            [
              diceText(part),
              part.mod ? "add modifier" : "",
              part.scale ? "+" + part.scale + " dice per level" : "",
            ]
              .filter(Boolean)
              .join(" "),
          );
          continue;
        }
        const amount = element(
          element(roll, "label", "Roll and type"),
          "input",
        );
        amount.value = diceText(part);
        amount.oninput = () =>
          amount.setCustomValidity(
            parseDice(amount.value)
              ? ""
              : "Enter dice and an optional type, e.g. 3d6 fire",
          );
        amount.onchange = () => {
          const parsed = parseDice(amount.value);
          if (!parsed) {
            amount.reportValidity();
            amount.value = diceText(part);
            amount.setCustomValidity("");
            return;
          }
          Object.assign(part, parsed);
          update();
        };
        const scale = element(
          element(roll, "label", "Dice per level"),
          "input",
        );
        scale.type = "number";
        scale.min = "0";
        scale.value = String(part.scale ?? 0);
        scale.onchange = () => {
          if (!scale.checkValidity()) {
            scale.value = String(part.scale ?? 0);
            return;
          }
          part.scale = +scale.value;
          update();
        };
        const mod = element(element(roll, "label", "Add modifier"), "input");
        mod.type = "checkbox";
        mod.checked = part.mod;
        mod.onchange = () => {
          part.mod = mod.checked;
          update();
        };
        button(roll, "Remove roll", () => {
          parts.splice(parts.indexOf(part), 1);
          update();
          draw(row.id);
        });
      }
      if (editable) {
        const footer = element(details, "footer");
        if (!def.defaults.manual)
          button(footer, "Add roll", () => {
            parts.push({
              count: 1,
              sides: 6,
              bonus: 0,
              mod: false,
              type: kind === "heal" ? "healing" : "",
            });
            update();
            draw(row.id);
          });
        button(footer, "Remove ability", async () => {
          if (
            !(await confirmAction(
              "Remove this " + i.title + " instance from " + page.title + "?",
            ))
          )
            return;
          entries.splice(entries.indexOf(row), 1);
          save();
          draw();
        });
      }
    }
  }
  draw();
}
