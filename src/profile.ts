export const skins = {
  Jade: "#087665",
  Amethyst: "#7545b6",
  Ember: "#b44324",
  Glacier: "#2463a0",
  Obsidian: "#333746",
  Custom: "",
};
export const avatars = [
  "🦊",
  "🐺",
  "🦉",
  "🐉",
  "🐈",
  "🦇",
  "🧙",
  "🛡️",
  "🌙",
  "🌿",
];
export const defaults = {
  display: "",
  avatar: "",
  color: "#73daca",
  skin: "Jade",
  custom: "#803757",
  finish: "Polished",
  sound: true,
  motion: true,
  visibility: "Everyone",
  presence: false,
  theme: "",
};
export type Profile = typeof defaults;
export function normalize(raw: Partial<Profile> = {}): Profile {
  raw ??= {};
  const hex = (s: unknown, d: string) =>
    typeof s === "string" && /^#[a-f0-9]{6}$/i.test(s) ? s : d;
  return {
    display:
      typeof raw.display === "string" ? raw.display.trim().slice(0, 48) : "",
    avatar: avatars.includes(raw.avatar!) ? raw.avatar! : "",
    color: hex(raw.color, defaults.color),
    custom: hex(raw.custom, defaults.custom),
    skin:
      typeof raw.skin === "string" && Object.hasOwn(skins, raw.skin)
        ? raw.skin
        : defaults.skin,
    finish: ["Marble", "Metal", "Glitter"].includes(raw.finish!)
      ? raw.finish!
      : defaults.finish,
    sound: typeof raw.sound === "boolean" ? raw.sound : defaults.sound,
    motion: raw.motion !== false,
    presence: raw.presence === true,
    visibility: ["Mine", "Off"].includes(raw.visibility!)
      ? raw.visibility!
      : "Everyone",
    theme: ["studio", "dark", "ocean", "tavern", "christmas", "light"].includes(
      raw.theme!,
    )
      ? raw.theme!
      : "",
  };
}
export function dieColor(p: Profile) {
  return skins[p.skin as keyof typeof skins] || p.custom;
}
export function publicProfile(p: Profile) {
  const { display, avatar, color } = p;
  return { display, avatar, color, finish: p.finish, dice: dieColor(p) };
}
