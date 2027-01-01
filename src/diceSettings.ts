import { prefs, saveProfile } from "./players";
import { dieColor, skins } from "./profile";
import { modal, dialog, $, input, notify } from "./tabletop";
import "./diceSettings.css";

export function diceSettings() {
  const draft = { ...prefs };
  modal(
    "Dice appearance",
    `<div class="diceStudio">
 <div class="diePreview" aria-label="Dice preview"></div>
 <div class="dieLine"><label>Preview die <select id="previewDie">${[4, 6, 8, 10, 12, 20, 100].map((n) => '<option value="' + n + '">d' + n + "</option>").join("")}</select></label><button type="button" id="tumble">Play preview</button></div>
 <div class="dieLine"><strong>Color</strong><span id="colorName"></span></div>
 <div class="swatches" role="group" aria-label="Dice color"></div>
 <strong>Finish</strong><div class="finishes" role="group" aria-label="Dice finish"></div>
 <label>Show 3D dice <select id="dieVisibility"><option>Everyone</option><option>Mine</option><option>Off</option></select></label>
 <label>Animate dice and turns<input type="checkbox" id="dieMotion"></label>
 <label>Dice sounds<input type="checkbox" id="dieSound"></label>
 <small>These settings affect your display. Choose who receives rolls in Chat.</small>
 <div class="dieLine"><button type="button" id="discardDice">Cancel</button><button class="accent">Save dice settings</button></div></div>`,
    () => {
      const { skin, custom, finish, motion, sound, visibility } = draft;
      if (
        saveProfile({
          ...prefs,
          skin,
          custom,
          finish,
          motion,
          sound,
          visibility,
        })
      )
        dialog.close();
      else notify("Couldn't save dice settings. Check your connection.");
    },
  );
  const root = dialog.querySelector<HTMLElement>(".diceStudio")!,
    preview = root.querySelector<HTMLElement>(".diePreview")!,
    colors = root.querySelector<HTMLElement>(".swatches")!,
    finishes = root.querySelector<HTMLElement>(".finishes")!;
  const die = input("previewDie");
  die.value = "20";
  let revision = 0;
  async function paint(play = false) {
    const version = ++revision;
    for (const b of colors.querySelectorAll("button"))
      b.ariaPressed = String(b.title === draft.skin);
    for (const b of finishes.querySelectorAll("button"))
      b.ariaPressed = String(b.textContent === draft.finish);
    $("colorName").textContent =
      draft.skin === "Custom" ? draft.custom : draft.skin;
    const { toss } = await import("./throw");
    if (version !== revision || !dialog.open || !root.isConnected) return;
    const sides = Number(die.value);
    toss(
      [sides, Math.max(1, Math.floor(sides * 0.65))],
      sides,
      dieColor(draft),
      { ...draft, motion: play && draft.motion, sound: play && draft.sound },
      preview,
    );
  }
  for (const [name, color] of Object.entries(skins)) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = b.ariaLabel = name;
    b.style.backgroundColor = color || draft.custom;
    b.onclick = () => {
      draft.skin = name;
      void paint();
    };
    colors.append(b);
  }
  const custom = document.createElement("input");
  custom.type = "color";
  custom.value = draft.custom;
  custom.ariaLabel = custom.title = "Custom color";
  custom.oninput = () => {
    draft.custom = custom.value;
    draft.skin = "Custom";
    colors.querySelector<HTMLElement>(
      '[title="Custom"]',
    )!.style.backgroundColor = draft.custom;
    void paint();
  };
  colors.append(custom);
  for (const finish of ["Polished", "Marble", "Metal", "Glitter"]) {
    const b = document.createElement("button");
    b.textContent = finish;
    b.type = "button";
    b.onclick = () => {
      draft.finish = finish;
      void paint();
    };
    finishes.append(b);
  }
  input("dieVisibility").value = draft.visibility;
  input("dieVisibility").onchange = () =>
    (draft.visibility = input("dieVisibility").value);
  for (const key of ["motion", "sound"] as const) {
    const box = input(key === "motion" ? "dieMotion" : "dieSound");
    box.checked = draft[key];
    box.onchange = () => {
      draft[key] = box.checked;
      if (box.checked) void paint(true);
    };
  }
  $("discardDice").onclick = () => dialog.close();
  $("tumble").onclick = () => void paint(true);
  die.onchange = () => void paint();
  void paint();
}
