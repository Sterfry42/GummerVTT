import { $, input, modal } from "./tabletop";
import { roll, rollMode } from "./dice";
import { recordRoll } from "./chat";
let shared:
  | ((expr: string, mode?: number, caption?: string, actor?: string) => void)
  | undefined;
export function connectTray(
  send: (expr: string, mode?: number, caption?: string, actor?: string) => void,
) {
  shared = send;
}
import { preferences } from "./preferences";
import { packageDice } from "./players";
const history: ReturnType<typeof roll>[] = [];
export function diceTray(
  expression?: string,
  actor?: { id: string; title: string },
) {
  modal(
    "Roll dice",
    `<div class="quick"></div><select aria-label="Roll mode" id="rollMode"><option value="0">Normal</option><option value="1">Advantage · d20</option><option value="-1">Disadvantage · d20</option></select><div class="row"><input id="formula" aria-label="Dice expression" maxlength="24" autocomplete="off" spellcheck="false"><button class="accent">Roll</button></div><small>d20 or 2d6 + 3 · Last 20 rolls on this device until reload</small><div id="outcome" role="status"></div><div id="recent"></div><button id="personalize" type="button">Player &amp; dice</button>`,
    () => {
      try {
        const mode = Number(input("rollMode").value);
        if (shared) {
          shared(field.value, mode, undefined, actor?.id);
          return;
        }
        const result = rollMode(field.value, mode);
        recordRoll(result, undefined, actor?.title, actor?.id);
        history.unshift(result);
        history.length = Math.min(20, history.length);
        field.value = result.label.split(" ")[0];
        draw();
      } catch (e) {
        $("outcome").textContent = (e as Error).message;
      }
    },
  );
  $("personalize").onclick = preferences;
  const field = input("formula");
  if (shared)
    field.form!.querySelector("small")!.textContent =
      "Roll visibility follows the Chat audience menu.";
  field.value = history[0]?.label.split(" ")[0] ?? "d20";
  function shortcut(host: Element, label: string, value: string) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = "Roll " + value;
    b.onclick = () => {
      field.value = value.split(" ")[0];
      if (value.includes(" "))
        input("rollMode").value = value.endsWith(" ADV") ? "1" : "-1";
      else if (!/^1?d20(?!\d)/i.test(value)) input("rollMode").value = "0";
      field.form!.requestSubmit();
    };
    host.append(b);
  }
  for (const sides of [4, 6, 8, 10, 12, 20, 100])
    shortcut(document.querySelector(".quick")!, "d" + sides, "d" + sides);
  for (const d of packageDice())
    shortcut(
      document.querySelector(".quick")!,
      d.label || "d" + d.sides,
      "d" + d.sides,
    );
  function draw() {
    const [last, ...rest] = history;
    if (!last) return;
    const out = $("outcome");
    out.replaceChildren();
    const total = document.createElement("strong");
    total.textContent = String(last.total);
    out.append(total, last.label + "  ·  [" + last.values.join(", ") + "]");
    $("recent").replaceChildren();
    for (const h of rest)
      shortcut($("recent"), h.label + " → " + h.total, h.label);
  }
  draw();
  if (expression) {
    field.value = expression;
    field.form!.requestSubmit();
  }
  field.select();
}
