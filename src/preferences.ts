import { avatars, skins, dieColor } from "./profile";
import { prefs, saveProfile } from "./players";
import { modal, dialog, input, $ } from "./tabletop";
import { roll } from "./dice";
export function preferences() {
  const p = { ...prefs };
  modal(
    "Player & dice",
    `<div class="personal">
 <label>Display name<input id="alias" maxlength="48" placeholder="Use account name"></label>
 <label>Avatar<select id="glyph"></select></label>
 <label>Player accent<input id="accentColor" type="color"></label>
 <label>Dice skin<select id="skin"></select></label>
 <label>Custom dice<input id="customDie" type="color"></label>
 <label>Show rolls<select id="showDice"><option>Everyone</option><option>Mine</option><option>Off</option></select></label>
 <div id="sampleDice"></div>
 <label>Preview<select id="sampleSides"></select></label><button type="button" id="testThrow">Roll preview</button>
 <label><input id="motion" type="checkbox"> Animate dice & turns</label>
 <label><input id="sound" type="checkbox"> Dice sounds</label>
 <label><input id="presence" type="checkbox"> Show online players</label>
 <button class="accent">Save preferences</button>
 </div><small>Applies across campaigns. Reduced motion follows your device. Roll audiences are set in Chat.</small>`,
    () => {
      p.display = input("alias").value;
      p.color = input("accentColor").value;
      p.avatar = input("glyph").value;
      if (saveProfile(p)) dialog.close();
    },
  );
  function choices(id: string, options: string[], value: string) {
    const el = $(id) as HTMLSelectElement;
    for (const s of options) el.add(new Option(s || "Default", s));
    el.value = value;
    return el;
  }
  input("alias").value = p.display;
  input("accentColor").value = p.color;
  choices("glyph", ["", ...avatars], p.avatar);
  const skin = choices("skin", Object.keys(skins), p.skin);
  const sample = choices(
    "sampleSides",
    ["d4", "d6", "d8", "d10", "d12", "d20", "d100"],
    "d20",
  );
  const host = $("sampleDice");
  async function preview() {
    const { toss } = await import("./throw");
    const r = roll("2" + sample.value);
    toss(r.values, +sample.value.slice(1), dieColor(p), p, host);
  }
  skin.onchange = () => {
    p.skin = skin.value;
    void preview();
  };
  input("customDie").value = p.custom;
  input("customDie").onchange = () => {
    p.custom = input("customDie").value;
    p.skin = skin.value = "Custom";
    void preview();
  };
  input("showDice").value = p.visibility;
  input("showDice").onchange = () => (p.visibility = input("showDice").value);
  for (const key of ["motion", "sound", "presence"] as const) {
    input(key).checked = p[key];
    input(key).onchange = () => {
      p[key] = input(key).checked;
      if (key !== "presence") void preview();
    };
  }
  sample.onchange = preview;
  $("testThrow").onclick = preview;
  void preview();
}
