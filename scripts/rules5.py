"""Normalize structured 2024 rules without running Foundry expressions."""
from collections import defaultdict

SKILLS = dict(zip(
    "acr ani arc ath dec his ins itm inv med nat prc prf per rel slt ste sur".split(),
    "Acrobatics|Animal Handling|Arcana|Athletics|Deception|History|Insight|Intimidation|Investigation|Medicine|Nature|Perception|Performance|Persuasion|Religion|Sleight of Hand|Stealth|Survival".split("|")))


def trait(value):
    if value.startswith("skills:"):
        return SKILLS.get(value[7:], value)
    return value


def reference(uuid, docs, issues):
    parts = uuid.split(".")
    if len(parts) < 4:
        issues["Malformed reference " + uuid] += 1
        return uuid
    pack, ident = parts[2], parts[-1]
    key = pack + "." + ident
    if key in docs:
        return key
    # Only map matching 2024 PHB references to already accepted SRD documents.
    if parts[1] == "dnd-players-handbook" and ident.startswith("phb"):
        candidate = pack + "24." + ident
        if candidate in docs and (pack == "equipment" or
                                  (pack == "spells" and docs[candidate]["type"] == "spell")):
            return candidate
    issues["Unresolved " + uuid] += 1
    return key


def visible(value):
    if isinstance(value, dict):
        return ", ".join(f"{k} {visible(v)}" for k, v in value.items() if v or v == 0)
    if isinstance(value, list):
        return ", ".join(map(visible, value))
    return str(value if value is not None else "").replace("@item.level", "slot level")


def rules(item, moves, docs, issues):
    s = item["system"]
    tables = defaultdict(list)
    grants = []

    def add(section, **row):
        tables[section].append({k.replace("_", " "): visible(v) for k, v in row.items()})

    def ref(uuid):
        return reference(uuid, docs, issues)

    def title(key):
        return docs.get(key, {}).get("name", key)

    if item["type"] == "class":
        cast = s.get("spellcasting") or {}
        add("Class rules", Identifier=s.get("identifier"), Primary=(s.get("primaryAbility") or {}).get("value"),
            Casting=cast.get("ability"), Progression=cast.get("progression"),
            Preparation=(cast.get("preparation") or {}).get("formula"), Wealth=s.get("wealth"))
    gear = s.get("startingEquipment") or []
    groups = {g.get("_id"): str(i) for i, g in enumerate(gear, 1)}
    for i, g in enumerate(gear, 1):
        target = g.get("key") or ""
        if target.startswith("Compendium."):
            target = ref(target)
        add("Starting equipment", Row=i, Group=groups.get(g.get("group"), ""),
            Type=g.get("type"), Item=target, Count=g.get("count"), Trained=g.get("requiresProficiency"))
    advances = s.get("advancement") or {}
    for a in advances.values() if isinstance(advances, dict) else advances:
        kind = a["type"]
        level = a.get("level") or 0
        cfg = a.get("configuration", {})
        base = dict(Level=level, Applies=a.get("classRestriction") or "all")
        name = a.get("name") or kind
        if kind == "ItemGrant":
            for entry in cfg.get("items", []):
                target = ref(entry["uuid"])
                optional = bool(entry.get("optional") or cfg.get("optional"))
                add("Progression", **base, Feature=target, Optional="Yes" if optional else "No",
                    Preparation=(cfg.get("spell") or {}).get("prepared"))
                if not optional:
                    grants.append([level, target])
        elif kind == "Trait":
            mode = cfg.get("mode", "default")
            for t in cfg.get("grants", []):
                add("Training", **base, Grant=trait(t), Mode=mode)
            for c in cfg.get("choices", []):
                add("Choices", **base, Name=name, Mode=mode, Count=c.get("count"),
                    Options=[trait(t) for t in c.get("pool", [])], Replace=cfg.get("allowReplacements"))
        elif kind == "ScaleValue":
            for at, val in cfg.get("scale", {}).items():
                add("Scaling", Level=at, Statistic=cfg.get("identifier") or name,
                    Value=val.get("value", val), Units=(cfg.get("distance") or {}).get("units"))
        elif kind == "ItemChoice":
            for at, c in cfg.get("choices", {}).items():
                pool = [title(ref(i["uuid"])) for i in cfg.get("pool", []) if isinstance(i,dict) and i.get("uuid")]
                add("Item choices", Level=at, Name=name, Type=cfg.get("type"), Count=c.get("count"),
                    Replace=c.get("replacement"), Pool=pool, Filter=cfg.get("restriction"), Open=cfg.get("allowDrops"))
        elif kind == "AbilityScoreImprovement":
            add("Ability improvements", **base, Name=name, Points=cfg.get("points"), Cap=cfg.get("cap"),
                Fixed=cfg.get("fixed"), Locked=cfg.get("locked"), Maximum=cfg.get("max"))
        elif kind == "ModifyItem":
            for change in cfg.get("changes", []):
                target = next((e.get("name") for e in item.get("effects", []) if e.get("_id")==change.get("_id")), "")
                add("Modifications", **base, Items=change.get("identifiers"), Modifier=target)
        elif kind in ("HitPoints", "Subclass", "Size"):
            add("Milestones", **base, Rule=kind, Options=cfg.get("sizes"))
        else:
            issues["Unsupported advancement " + kind] += 1

    # Preserve modifier definitions as data, never execute source scripts.
    effects = item.get("effects") or []
    targets = {"bonuses.abilities.save": "Saving throws", "bonuses.mwak.attack": "Melee weapon attacks",
               "bonuses.rwak.attack": "Ranged weapon attacks", "bonuses.msak.attack": "Melee spell attacks",
               "bonuses.rsak.attack": "Ranged spell attacks"}
    for effect in effects:
        changes = (effect.get("system") or {}).get("changes") or effect.get("changes") or []
        for change in changes:
            target = (change.get("key") or "").removeprefix("system.")
            add("Modifiers", Name=effect.get("name"), Target=targets.get(target, target),
                Operation=change.get("type") or change.get("mode"), Value=change.get("value"),
                Duration=effect.get("duration"), Disabled=effect.get("disabled"))
        for status in effect.get("statuses") or []:
            add("Conditions", Name=effect.get("name"), Condition=status, Duration=effect.get("duration"))
    uses = s.get("uses") or {}
    if uses.get("max"):
        add("Resources", Maximum=uses["max"], Recovery=uses.get("recovery"))
    versatile = (s.get("damage") or {}).get("versatile") or {}
    if versatile.get("number") and versatile.get("denomination"):
        add("Weapon options", Rule="Versatile", Damage=f"{versatile['number']}d{versatile['denomination']}")
    for i, move in enumerate(moves, 1):
        if uuid := move.pop("spellRef", None):
            key = ref(uuid)
            move["spellId"] = key
            move["name"] = "Cast " + title(key)
            add("Spells", Action=i, Spell=key, Level=move.get("castLevel"), Cost=move.get("cost"))
        if move.get("recovery"):
            add("Recovery", Action=i, Name=move["name"], Recovery=move["recovery"])
    return dict(tables), grants
