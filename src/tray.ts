import { $, input, modal } from "./tabletop";
import { roll } from "./dice";
let shared: ((expr: string) => void) | undefined;
export function connectTray(send: (expr: string) => void) {
  shared = send;
}
const history: ReturnType<typeof roll>[] = [];
export function diceTray(expression?: string) {
  modal(
    "Roll dice",
    `<div class="quick"></div><div class="row"><input id="formula" aria-label="Dice expression" maxlength="24" autocomplete="off" spellcheck="false"><button class="accent">Roll</button></div><small>d20 or 2d6 + 3 · Last 20 rolls on this device until reload</small><div id="outcome" role="status"></div><div id="recent"></div>`,
    () => {
      try {
        if (shared) {
          shared(field.value);
          return;
        }
        const result = roll(field.value);
        history.unshift(result);
        history.length = Math.min(20, history.length);
        field.value = result.label;
        draw();
      } catch (e) {
        $("outcome").textContent = (e as Error).message;
      }
    },
  );
  const field = input("formula");
  if (shared)
    field.form!.querySelector("small")!.textContent =
      "Rolls are shared with everyone in the session.";
  field.value = history[0]?.label ?? "d20";
  function shortcut(host: Element, label: string, value: string) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = "Roll " + value;
    b.onclick = () => {
      field.value = value;
      field.form!.requestSubmit();
    };
    host.append(b);
  }
  for (const sides of [4, 6, 8, 10, 12, 20, 100])
    shortcut(document.querySelector(".quick")!, "d" + sides, "d" + sides);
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
