import revisedDefaults from "./revisedDefaults.json" with { type: "json" };
import type { Area } from "../areas.ts";
import { spellAbility } from "./fiveMath.ts";
import { composition, definitions } from "./components.ts";
import { isType } from "./policy.ts";
import type { Context, PlayAction, ResultLine, Step } from "../actions.ts";
import type { Token } from "../model.ts";
import { rowsOf } from "../sections.ts";
import {
  abilities,
  key,
  modifier,
  proficiency,
  features,
  type Record5,
} from "./revised.ts";
import { bonus, slots, healthChange } from "./pc.ts";
import { types } from "./registry.ts";
import { fromPage } from "./ruleTables.ts";
export type Activity = {
  units?: string;
  width?: string;
  height?: string;
  angle?: string;
  sizeFormula?: string;
  length?: string;
  radius?: string;
  rangeUnits?: string;
  rangeValue?: string;
  origin?: string;
  affects?: string;
  count?: string;
  special?: string;
  useSpellRange?: boolean;
  spellId?: string;
  castLevel?: number;
  cost?: string;
  recovery?: string;
  name: string;
  text?: string;
  kind: string;
  ability: string;
  attack?: string;
  extra: number;
  flat: boolean;
  manual: boolean;
  save?: string;
  dc?: number | string;
  onSave?: string;
  timing?: string;
  distance?: number;
  shape?: string;
  size?: number;
  multiple: boolean;
  selfOnly: boolean;
  parts: {
    count: number;
    sides: number;
    bonus: number;
    mod: boolean;
    type: string;
    scale?: number;
  }[];
};
export function spellArea(a?: Activity): Area | undefined {
  if (
    !a?.size ||
    !Number.isFinite(a.size) ||
    a.size <= 0 ||
    (a.units && a.units !== "ft")
  )
    return;
  const shape = ["sphere", "radius", "circle", "cylinder"].includes(
    a.shape ?? "",
  )
    ? "circle"
    : a.shape;
  if (
    shape !== "cone" &&
    shape !== "cube" &&
    shape !== "square" &&
    shape !== "line" &&
    shape !== "circle"
  )
    return;
  const width = Number(a.width),
    angle = Number(a.angle);
  return {
    shape,
    size: a.size / 5,
    origin:
      shape === "cone" || shape === "line" || a.origin === "self"
        ? "caster"
        : "point",
    width: width > 0 && Number.isFinite(width) ? width / 5 : undefined,
    angle: angle > 0 && angle < 180 ? angle : undefined,
  };
}
let records: Record5[] = [];
const byId = definitions,
  spells = new Map<string, Record5 | undefined>();
export function setRecords(rows: Record5[]) {
  records = rows;
  byId.clear();
  spells.clear();
  for (const r of rows) {
    const defaults = revisedDefaults[r.id as keyof typeof revisedDefaults];
    if (defaults) r.fields = { ...defaults, ...r.fields };
    byId.set(r.id, r);
    if (r.kind === "spell") {
      const name = r.name.toLowerCase();
      spells.set(name, spells.has(name) ? undefined : r);
    }
  }
}
export function verdict(lines: ResultLine[], t: Token, ctx: Context) {
  const attack = lines.find((s) => s.role === "attack");
  if (!attack) return;
  const target = (ctx.resolveTarget ?? ctx.read)(t.target?.objectId ?? "");
  if (!target && !t.instance) return;
  const ac = (t.instance ?? target!).properties["standard.ac"];
  const faces = attack.roll.values;
  const die = attack.roll.label.endsWith(" DIS")
    ? Math.min(...faces)
    : Math.max(...faces);
  if (die === 1) return "Miss";
  if (die === 20) return "Critical hit · roll extra damage";
  if (typeof ac === "number") return attack.roll.total >= ac ? "Hit" : "Miss";
}
const signed = (n: number) => (n > 0 ? "+" + n : n ? String(n) : "");
export function fiveActions(ctx: Context): PlayAction[] {
  const p = ctx.actor,
    npc = p.typeId === "five.npc",
    pc = p.typeId === "five.pc";
  if (!pc && !npc) return [];
  const get = (k: string) => p.properties[key(k)];
  const prof = npc
    ? typeof get("cr") === "number"
      ? Math.max(2, Math.ceil(Number(get("cr")) / 4) + 1)
      : NaN
    : typeof get("level") === "number"
      ? proficiency(Number(get("level")))
      : NaN;
  const mod = (ab: string) =>
    typeof get(ab) === "number" ? modifier(Number(get(ab))) : NaN;
  const result: PlayAction[] = [];
  for (const ab of abilities)
    for (const save of [false, true]) {
      const n = npc
        ? mod(ab) +
          (save && String(get("saves")).split(/, */).includes(ab) ? prof : 0)
        : bonus(p, ab, save ? "save" : undefined);
      if (!Number.isFinite(n) || !Number.isFinite(mod(ab))) continue;
      result.push({
        id: ab + (save ? "Save" : "Check"),
        group: save ? "Saving throws" : "Checks",
        name: ab.toUpperCase() + (save ? " save" : " check"),
        detail: "d20" + signed(n),
        target: "self",
        plan: (c) => ({
          steps: [
            {
              label: save ? "Save" : "Check",
              role: "check",
              expr: "d20" + signed(n + (c.modifier ?? 0)),
            },
          ],
        }),
      });
    }
  function add(
    r: Record5 | undefined,
    id: string,
    title: string,
    intent: NonNullable<PlayAction["intent"]>,
    available = true,
    description = "",
    entryId?: string,
  ) {
    const spell = intent === "cast",
      weapon = intent === "attack",
      level = Number(r?.fields.level);
    const pool = slots(p);
    const levels =
      spell && level > 0
        ? pool.counts.flatMap(([remaining, max], i) =>
            i + 1 >= level && (max || i + 1 === level)
              ? [{ value: i + 1, remaining }]
              : [],
          )
        : undefined;
    const moves = r?.activities?.length ? r.activities : [undefined];
    // Some innate spells are embedded in multiple source features.
    // Keep the source index stable for saved favorites and recorded actions.
    const seen = new Set<string>();
    moves.forEach((a, i) => {
      if (a && npc) {
        const signature = JSON.stringify(a);
        if (seen.has(signature)) return;
        seen.add(signature);
      }
      const name =
        a && npc ? a.name : moves.length > 1 ? a?.name || title : title;
      const txt =
        a?.text ||
        description ||
        r?.text ||
        "Resolve using the character sheet.";
      const category = a?.attack && !spell ? "attack" : intent;
      const klass = composition(p)?.parts.filter(
        (c) => c.type === "five.class",
      );
      const casting =
        (klass?.length === 1
          ? klass[0].record?.tables?.["Class rules"]?.[0]?.Casting
          : undefined) ??
        spellAbility[
          klass
            ? klass.length === 1
              ? String(klass[0].record?.fields.identifier ?? "")
              : ""
            : String(get("class")).toLowerCase()
        ];
      const ability =
        a?.ability === "best"
          ? mod("dex") > mod("str")
            ? "dex"
            : "str"
          : a?.ability === "spell"
            ? casting
            : a?.ability;
      const needs =
        !!a &&
        ((!!a.attack && !a.flat) ||
          a.parts.some((s) => s.mod) ||
          a.dc === "spellcasting");
      const selectable =
        needs && spell
          ? Array.from(new Set([casting, "int", "wis", "cha"].filter(Boolean)))
          : undefined;
      const range = a?.distance ? Math.ceil(a.distance / 5) : undefined;
      const area = spellArea(a);
      const radius = area?.shape === "circle" ? area.size : undefined;
      const auto =
        !!a &&
        !a.manual &&
        (!needs || !!selectable || Number.isFinite(mod(ability ?? ""))) &&
        (!a.attack || a.flat || Number.isFinite(prof));
      const attackMod =
        a?.attack && auto
          ? (a.flat ? 0 : mod(ability ?? "") + prof) + a.extra
          : NaN;
      const basic = [
        Number.isFinite(attackMod) ? "d20" + signed(attackMod) : "",
        a?.distance ? a.distance + " ft" : r?.fields.range,
        a?.shape
          ? [a.size ?? a.sizeFormula, a.units || "ft", a.shape].join(" ")
          : "",
        spell && Number.isFinite(level)
          ? level
            ? "Level " + level
            : "Cantrip"
          : "",
        r?.fields.casting || a?.timing,
        a?.castLevel ? "Cast at level " + a.castLevel : "",
        a?.cost?.replaceAll("itemUses", "uses"),
        a?.recovery,
        levels?.map((s) => "L" + s.value + " × " + s.remaining).join(" / "),
      ]
        .filter(Boolean)
        .join(" · ");
      result.push({
        id: id + ":" + i,
        entryId,
        name,
        intent: category,
        group: {
          attack: "Attacks",
          cast: "Spells",
          use: "Items",
          ability: "Abilities",
        }[category],
        source: title,
        description: txt,
        detail: basic,
        range,
        radius,
        area,
        target: area
          ? "area"
          : !a
            ? "optional"
            : a.selfOnly
              ? "self"
              : radius
                ? "area"
                : a.shape || a.multiple
                  ? "multiple"
                  : a.attack || a.parts.length || a.save
                    ? "single"
                    : "optional",
        response:
          a?.save && abilities.some((ab) => ab === a.save)
            ? { id: a.save + "Save", label: a.save.toUpperCase() + " save" }
            : undefined,
        weapon: weapon && pc,
        melee: auto && a?.attack === "melee" && !spell,
        levels,
        abilities: selectable,
        unavailable: available ? undefined : "Equip this weapon first",
        warning: !auto
          ? "Manual resolution"
          : ctx.event?.phase === "running" &&
              ctx.token &&
              ctx.event.current !== ctx.token.id
            ? "Outside your turn"
            : undefined,
        plan(c) {
          const slot = c.level ?? level;
          let consume: (() => void) | undefined;
          if (levels && !c.manual) {
            const pair = pool.counts[slot - 1];
            if (!pair?.[0])
              throw Error(
                "No slots remaining. Choose another level or resolve manually.",
              );
            consume = () => {
              pair[0]--;
              pool.store();
            };
          }
          const steps: Step[] = [],
            notes: string[] = [];
          if (!auto || c.manual || !a) return { steps, note: txt, consume };
          const attr = c.ability || ability;
          if (needs && !a.flat && !Number.isFinite(mod(attr ?? "")))
            throw Error("Choose a casting ability or resolve manually.");
          const m = mod(attr ?? "");
          if (a.attack) {
            const n =
              (a.flat ? 0 : m + (c.untrained && weapon ? 0 : prof)) +
              a.extra +
              (c.modifier ?? 0);
            steps.push({
              role: "attack",
              label: a.attack + " " + (spell ? "spell" : "weapon") + " attack",
              expr: "d20" + signed(n),
            });
          }
          if (a.save) {
            const dc =
              typeof a.dc === "number"
                ? a.dc
                : 8 +
                  prof +
                  mod(a.dc === "spellcasting" ? (attr ?? "") : (a.dc ?? ""));
            notes.push(
              a.save.toUpperCase() +
                " save" +
                (Number.isFinite(dc) ? " DC " + dc : "") +
                " · " +
                (a.onSave === "half"
                  ? "half on success"
                  : "resolve outcome manually"),
            );
          }
          for (const part of a.parts) {
            const n =
              part.count +
              (part.scale || 0) * Math.max(0, (slot || 0) - (level || 0));
            const healing = a.kind === "heal" && part.type === "healing";
            if (a.kind === "heal" && !healing) {
              notes.push(txt);
              continue;
            }
            steps.push({
              effect: part.type || undefined,
              role: healing ? "healing" : "damage",
              label: (part.type || "") + (healing ? "" : " damage"),
              expr:
                n + "d" + part.sides + signed(part.bonus + (part.mod ? m : 0)),
            });
          }
          if (spell && level) notes.push("Level " + slot + " slot");
          if (spell && level === 0 && steps.some((s) => s.role === "damage"))
            notes.push("Base cantrip · check level scaling");
          if (!steps.length || a.save) notes.push(txt);
          return { steps, note: notes.join(" · "), consume };
        },
      });
    });
  }
  if (npc) {
    const r = fromPage(p, byId.get(p.semanticKey ?? ""));
    if (r) add(r, "npc", p.title, "ability");
  }
  const model = composition(p);
  if (model) {
    for (const c of model.parts) {
      const e = c.entry,
        id = "entry:" + e.id + ":" + e.source;
      let r = c.record;
      // Imported activity formulas cannot be inferred from changed dice text.
      // Preserve the local description and offer manual resolution in that case.
      if (
        r &&
        !c.configured &&
        !r.tables?.Abilities &&
        !e.source.startsWith("pkg:") &&
        ["spell", "weapon", "consumable"].includes(r.kind)
      ) {
        const changed =
          String(c.properties["five.damage"] ?? "") !==
            String(r.fields.damage ?? "") ||
          (r.kind === "spell" &&
            Number(c.properties["five.level"]) !== Number(r.fields.level));
        if (changed)
          r = {
            ...r,
            activities: [],
            fields: { ...r.fields, level: Number(c.properties["five.level"]) },
          };
      }
      const text = String(c.properties["standard.description"] ?? "");
      if (c.type === "five.spell") {
        if (
          e.values["local.prepared"] === true ||
          c.properties["five.level"] === 0
        )
          add(r, id, c.title, "cast", true, text, e.id);
      } else if (
        isType(c.type, "core.item") &&
        Number(e.values["local.quantity"] ?? 1) > 0
      ) {
        const weapon =
          r?.kind === "weapon" ||
          c.type === "five.weapon" ||
          c.properties["five.category"] === "Weapon";
        if (!weapon || e.values["local.equipped"] === true)
          add(r, id, c.title, weapon ? "attack" : "use", true, text, e.id);
      } else if (c.type === "five.feat" || r?.activities?.length)
        add(r, id, c.title, "ability", true, text, e.id);
    }
  } else {
    for (const row of rowsOf(p)) {
      const item = ctx.read(row.id);
      if (!item) continue;
      const r = fromPage(item, byId.get(item.semanticKey ?? ""));
      const weapon =
        r?.kind === "weapon" ||
        item.typeId === "five.weapon" ||
        item.properties["five.category"] === "Weapon";
      add(
        r,
        "item:" + item.id,
        item.title,
        weapon ? "attack" : "use",
        !weapon || row.equipped,
        String(
          item.properties["standard.description"] ||
            item.properties["five.damage"] ||
            "",
        ),
      );
    }
    for (const name of String(get("spells") ?? "")
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      const r = spells.get(name.toLowerCase());
      add(r, "spell:" + (r?.id ?? name), name, "cast");
    }
  }
  if (pc)
    for (const r of features(records, p))
      if (r.kind === "spell") {
        if (
          !model?.parts.some(
            (c) =>
              c.record?.id === r.id &&
              c.entry.values["local.prepared"] === true,
          )
        )
          add(r, "feature:" + r.id, r.name, "cast");
      } else add(r, "feature:" + r.id, r.name, "ability");
  return result;
}
export function installHealth() {
  for (const id of ["five.pc", "five.npc"])
    types.get(id)!.sheet!.adjustHealth = healthChange;
}
