import { preferences } from "./preferences";
import { contextMenu } from "./commands";
import { skins, type Profile } from "./profile";
import { packageDice, prefs, saveProfile } from "./players";
import { shift } from "./modifiers";
import { rollAudience, submitDice } from "./chat";
import { notify } from "./tabletop";
type Actor = { id: string; title: string; token?: string; board?: string };
export function diceTray(
  expression?: string,
  actor?: Actor,
  mode = 0,
  caption?: string,
) {
  if (expression && !shift) {
    try {
      return submitDice(expression, mode, actor, caption);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (
    document.body.dataset.role === "spectator" ||
    document.querySelector(".exitPreview")
  )
    return;
  const previous = document.querySelector<HTMLElement>(".diceMini");
  if (previous) {
    previous.remove();
    if (!expression) return;
  }
  const f = document.createElement("form");
  f.popover = "auto";
  f.className = "diceMini";
  f.innerHTML =
    '<header></header><div class="compose"></div><input aria-label="Dice expression" maxlength="30" placeholder="2d6 + 3" required><select aria-label="Roll mode"><option value="0">Normal</option><option value="1">Advantage · d20</option><option value="-1">Disadvantage · d20</option></select><small role="alert"></small><footer><button type="button">Player &amp; dice</button><button class="accent">Roll</button></footer>';
  const input = f.querySelector("input")!,
    select = f.querySelector("select")!;
  const header = f.querySelector("header")!;
  header.textContent = (actor?.title || "Roll dice") + " · " + rollAudience();
  input.value = expression || "d20";
  select.value = String(mode);
  let composing = false;
  input.oninput = () => (composing = true);
  for (const { sides, label } of [
    ...[4, 6, 8, 10, 12, 20, 100].map((sides) => ({
      sides,
      label: "d" + sides,
    })),
    ...packageDice(),
  ]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label || "d" + sides;
    b.title = "Select die · click again to add one";
    b.onclick = () => {
      const m = /^(\d*)d(\d+)(.*)$/i.exec(input.value);
      const n =
        composing && m && +m[2] === sides
          ? Math.min(100, Number(m[1] || 1) + 1)
          : 1;
      input.value = (n === 1 ? "" : n) + "d" + sides + (m?.[3] || "");
      if (n !== 1 || sides !== 20) select.value = "0";
      composing = true;
      input.focus();
    };
    f.querySelector(".compose")!.append(b);
  }
  f.querySelector<HTMLButtonElement>("footer button")!.onclick = () => {
    f.remove();
    preferences();
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    try {
      submitDice(input.value, Number(select.value), actor, caption);
      f.hidePopover();
    } catch (error) {
      f.querySelector("small")!.textContent = (error as Error).message;
    }
  };
  f.ontoggle = () => {
    if (!f.matches(":popover-open")) f.remove();
  };
  (
    Array.from(document.querySelectorAll("dialog[open]")).at(-1) ??
    document.body
  ).append(f);
  f.showPopover();
  input.select();
}

// Personal display settings never change the audience selected in Chat.
export function diceMenu(event: MouseEvent) {
  if (
    document.body.dataset.role === "spectator" ||
    document.querySelector(".exitPreview")
  )
    return;
  document.querySelector(".diceMini")?.remove();
  const update = (change: Partial<Profile>) => {
    if (!saveProfile({ ...prefs, ...change }))
      notify("Couldn't save dice settings. Check your connection.");
  };
  contextMenu(event, [
    {
      label: "Quick roll · " + rollAudience(),
      run: () => diceTray(),
      children: [20, 12, 10, 8, 6, 4, 100].map((n) => ({
        label: "Roll d" + n,
        run: () => diceTray("d" + n),
      })),
    },
    {
      label: "Dice skin · " + prefs.skin,
      run: preferences,
      children: Object.keys(skins).map((skin) => ({
        label: skin,
        run: () => update({ skin }),
      })),
    },
    {
      label: "3D dice · " + prefs.visibility,
      run: preferences,
      children: ["Everyone", "Mine", "Off"].map((visibility) => ({
        label: visibility,
        run: () => update({ visibility }),
      })),
    },
    {
      label: (prefs.motion ? "Disable" : "Enable") + " dice & turn animations",
      run: () => update({ motion: !prefs.motion }),
    },
    {
      label: (prefs.sound ? "Mute" : "Enable") + " dice sounds",
      run: () => update({ sound: !prefs.sound }),
    },
    { label: "Player & dice preferences", run: preferences },
  ]);
}
