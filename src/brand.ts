import twinLocks from "./marks/TwinLocks.svg?raw";
import original from "./marks/Original.svg?raw";
import loop from "./marks/Loop.svg?raw";
import drift from "./marks/Drift.svg?raw";
import plait from "./marks/Plait.svg?raw";
import { $, modal, dialog } from "./tabletop";

const alternatives = [
  ["Twin Locks Color", twinLocks],
  ["Loop", loop],
  ["Drift", drift],
  ["Plait", plait],
  ["Original", original],
];
export function brand() {
  const brand = $("brand");
  const mono = brand.querySelector("svg")!.outerHTML;
  const marks = [["Twin Locks", mono], ...alternatives];
  let current = 0;
  try {
    const saved = localStorage.getItem("gummer.mark");
    const found = marks.findIndex(([name]) => saved === name);
    if (found >= 0) current = found;
  } catch {}
  const icon = document.createElement("link");
  icon.rel = "icon";
  document.head.append(icon);
  function show(i: number) {
    const [name, svg] = marks[i];
    brand.innerHTML = svg + "<span>Gummer</span>";
    brand.title = "Home · Right-click to change logo (" + name + ")";
    const favicon = svg === mono ? twinLocks : svg;
    icon.href =
      "data:image/svg+xml," +
      encodeURIComponent(favicon.replaceAll("currentColor", "#85efcd"));
  }
  show(current);
  brand.oncontextmenu = (event) => {
    event.preventDefault();
    event.stopPropagation();
    modal(
      "Choose a mark",
      '<div id="logos"></div><small>Preview in the header and browser tab. Your choice stays on this device.</small><button class="accent">Use this mark</button>',
      () => {
        current = choice;
        try {
          localStorage.setItem("gummer.mark", marks[choice][0]);
        } catch {}
        dialog.close();
      },
    );
    let choice = current;
    const logos = $("logos");
    marks.forEach(([name, svg], i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", "Gummer " + name);
      b.setAttribute("aria-pressed", String(i === choice));
      b.innerHTML =
        '<span class="markLarge">' +
        svg +
        '</span><span class="lockup">' +
        svg +
        'Gummer</span><span class="markTiny">' +
        svg +
        name +
        "</span>";
      b.onclick = () => {
        choice = i;
        show(i);
        for (const el of logos.children)
          el.setAttribute("aria-pressed", String(el === b));
      };
      logos.append(b);
    });
    dialog.addEventListener("close", () => show(current), { once: true });
  };
}
