import type { Card } from "./actions";
import { throwsFor } from "./effects";
import { normalize, dieColor, type Profile } from "./profile";
import { packages } from "./packages/registry";
import type { Workspace } from "./storage";
let workspace: Workspace;
export function bindDice(w: Workspace) {
  workspace = w;
}
export function packageDice() {
  return [...packages.values()]
    .filter((p) => workspace?.enabled(p.id))
    .flatMap((p) => p.dice ?? []);
}
export type Player = {
  id: string;
  name: string;
  display?: string;
  avatar?: string;
  color?: string;
  online?: boolean;
};
export let people: Player[] = [];
function localProfile() {
  try {
    return normalize(JSON.parse(localStorage.getItem("gummer.player") ?? "{}"));
  } catch {
    return normalize();
  }
}
export let prefs = localProfile();
let publish: ((p: Profile) => number) | undefined;
export function receiveProfile(
  p: Profile,
  online: Player[],
  send: (p: Profile) => number,
) {
  const changed =
    JSON.stringify([p, online]) !== JSON.stringify([prefs, people]);
  publish = send;
  prefs = normalize(p);
  people = online;
  if (changed) window.dispatchEvent(new Event("players-update"));
}
export function saveProfile(p: Profile) {
  const next = normalize(p);
  if (publish) {
    if (!publish(next)) return false;
  } else localStorage.setItem("gummer.player", JSON.stringify(next));
  prefs = next;
  window.dispatchEvent(new Event("players-update"));
  return true;
}
export function animateRoll(
  values: number[],
  label: string,
  mine = true,
  color = dieColor(prefs),
  hungerDice = 0,
) {
  if (prefs.visibility === "Off" || (!mine && prefs.visibility === "Mine"))
    return;
  const sides = Number(/d(\d+)/i.exec(label)?.[1] || 20);
  const mixed = hungerDice
    ? values.map((value, i) => ({
        sides,
        value,
        effect: i >= values.length - hungerDice ? "hunger" : undefined,
      }))
    : undefined;
  void import("./throw").then((m) =>
    m.toss(values, sides, color, prefs, undefined, mixed),
  );
}

export function animateAction(
  card: Card,
  mine = true,
  color = dieColor(prefs),
) {
  if (
    card.flare &&
    prefs.motion &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    window.dispatchEvent(new CustomEvent("area-flare", { detail: card.flare }));
  if (prefs.visibility === "Off" || (!mine && prefs.visibility === "Mine"))
    return;
  const groups = throwsFor(card.lines);
  void import("./throw").then((m) => {
    for (const dice of groups)
      if (dice.length)
        m.toss(
          dice.map((d) => d.value),
          dice[0].sides,
          color,
          prefs,
          undefined,
          dice,
        );
  });
}
