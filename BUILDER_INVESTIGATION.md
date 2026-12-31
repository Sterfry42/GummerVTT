# Guided character creation and advancement

Investigation against Gummer [1667c70](https://github.com/Sterfry42/GummerVTT/tree/1667c7026581365ec73414d594f4200258e4530f) and Foundry dnd5e [release-6.1.2](https://github.com/foundryvtt/dnd5e/tree/release-6.1.2/packs/_source). Static inspection of code, shipped records and selected upstream packs. Proposed behavior below is separate from the [current journey](journeys/J4.md).

**Recommendation.** Follow one character from Sage and Wizard through Scholar and Evoker. Make each automatic result explainable from a rule page. This tests eligibility in both directions, an overlapping grant, a level-dependent choice and preservation of manual edits before we commit to a general builder API.

## What survives today

[Importer](scripts/foundry.py) → [compressed records](src/packages/revised.txt) → [Record5 and materialization](src/packages/revised.ts) → [component projection](src/packages/components.ts) → [builder](src/fiveUI.ts) and [sheet](src/character.ts).

- The seven input packs cover rules, classes, origins, feats, equipment, actors and spells. Journal pages follow a separate text path. Other documents pass a CC-BY-4.0 metadata filter and type exclusions. Keep that boundary when following external references.
- Decoding the shipped file yields 2,194 records including 12 classes, 12 subclasses, 9 species, 4 backgrounds, 305 feats/features and 339 spells. Only Evoker is bundled for Wizard. A comparison UI needs a second campaign-authored option to test realistically.
- Descriptions flatten many links into names or labels. Materialization copies fields and description and retains semanticKey. The grant evaluator looks up the package record. Editing description prose cannot change a grant. Presenting a read-only progression table alone would leave this problem intact.
- Classes already carry local levels. The evaluator finds a subclass's parent and checks its level, hardcodes level three, reads direct grants from class, subclass, race and background, then deduplicates by target ID. It does not follow a granted feature's own grants. A deduplicated display cannot tell us which of two sources to remove.
- The GM can create from the builder. A joining player can create by name/type and later use Advance. Creation fills HP and uses a [class-name save map](src/packages/pc.ts). Advance changes levels but leaves HP adjustment to the player. Added spells start prepared. Existing gear and spells survive. Reuse the same owned page and editor permissions when introducing a guided entry from the chooser.

### Reference integrity comes first

Of 322 emitted grant edges, 221 resolve by exact ID. The 101 misses represent 87 distinct targets. These are data checks, not 101 observed user failures.

| Source | Edges | Missing | Investigation |
|---|---:|---:|---|
| Class | 140 | 3 | Barbarian and Monk unarmed strikes, Monk Self-Restoration |
| Subclass | 58 | 0 | Direct links only |
| Species | 26 | 4 | Dragonborn, Elf, Gnome and Tiefling ancestry or lineage features |
| Background | 4 | 0 | A resolved feat can still require choices |
| Feature | 94 | 94 | Every spells.* miss has a spells24.* candidate with the same final ID |

For example, Life Domain Spells points to spells.phbsplAid0000000. The shipped Aid key is spells24.phbsplAid0000000. Validate pack, document kind, edition and identity before mapping. Preserve the original UUID and report ambiguous or missing targets. Fixing the keys alone still leaves the one-level evaluator. Test the entire path from subclass through feature to spell, including level gates and removing one of multiple sources.

Reproduce from the repository root with Python's standard library.

```python
import base64, gzip, json
from collections import Counter
from pathlib import Path
rows = json.loads(gzip.decompress(base64.b64decode(Path("src/packages/revised.txt").read_bytes())))
ids = {r["id"] for r in rows}
edges = [(r["kind"], t) for r in rows for _, t in r["grants"]]
missing = [(k, t) for k, t in edges if t not in ids]
print(len(rows), Counter(k for k, _ in edges), Counter(k for k, _ in missing))
print(len(set(t for _, t in missing)))
print(sum(t.startswith("spells.") and "spells24." + t.split(".", 1)[1] in ids for _, t in missing))
```

## Foundry data we can recover

Counted system.advancement entries by type in the 12 [base class YAML documents](https://github.com/foundryvtt/dnd5e/tree/release-6.1.2/packs/_source/classes24), excluding their subclasses and features. These 278 entries are groups, not the individual grant edges above.

| Type | Count | What to expose |
|---|---:|---|
| ItemGrant | 100 | Today only nonoptional items become level/ID pairs. Preserve source entry ID, original level (zero currently becomes one), restrictions and optionality. |
| Trait | 60 | Fixed grants, choice count, pool, mode, replacement policy and primary/multiclass restrictions |
| AbilityScoreImprovement | 63 | Points, fixed assignments, locked abilities, caps and recommendations |
| ScaleValue | 31 | Named level tables for statistics and resources |
| HitPoints | 12 | Trigger the HP decision. Store the actual roll or chosen gain once. |
| Subclass | 12 | Derive when to ask from the entry and filter compatible pages by parent |

Only ItemGrant currently enters the advancement loop's output. The other 178 entries are candidates for conversion. The counts do not measure percent completeness.

### Worked examples

- [Wizard](https://github.com/foundryvtt/dnd5e/blob/release-6.1.2/packs/_source/classes24/wizard/wizard.yml) has 17 entries including five grant groups yielding seven links. Shipped fields are hit die and identifier. Recover primary ability, casting ability, progression, preparation formula, cantrips and maximum prepared scales. Resolve known scale references through a typed lookup. Keep unfamiliar formulas visible for manual handling.
- [Sage](https://github.com/foundryvtt/dnd5e/blob/release-6.1.2/packs/_source/origins24/backgrounds/sage.yml) ships with empty fields and one feat grant. Recover its ability allocation, Arcana, History and tool training. [Scholar](https://github.com/foundryvtt/dnd5e/blob/release-6.1.2/packs/_source/classes24/wizard/class-features/scholar.yml) has a level-two expertise choice. The same Arcana that should disappear from ordinary new training can become eligible here. Pool membership alone is insufficient.
- [Wizard Spellcasting](https://github.com/foundryvtt/dnd5e/blob/release-6.1.2/packs/_source/classes24/wizard/class-features/spellcasting.yml) has an empty advancement object. The six initial spells, four prepared and two additions on later Wizard levels are described in prose. Author explicit package rows and a verified Wizard spell list. Separate learned, prepared and available slots. Do not infer class eligibility from school or auto-prepare the entire book.
- [Mystic Arcanum](https://github.com/foundryvtt/dnd5e/blob/release-6.1.2/packs/_source/classes24/warlock/class-features/mystic-arcanum.yml) has four ItemChoice entries with level-specific acquisition and replacement. An empty explicit pool can still describe a filtered choice. See [Foundry's choice model](https://github.com/foundryvtt/dnd5e/wiki/Advancement-Type-Item-Choice).
- Starting gear includes nested AND/OR groups, quantities, proficiency conditions and wealth. Across the base class files, 66 Compendium key references point outside the system to dnd-players-handbook. Only 50 have an equipment24 candidate by suffix. Preserve unresolved alternatives and permit manual selection. Never silently substitute or fetch missing content.
- [Cone of Cold](https://github.com/foundryvtt/dnd5e/blob/release-6.1.2/packs/_source/spells24/5th-level/cone-of-cold.yml) already ships with cone, size 60, Constitution save, half on success and cold damage. [Activity conversion](scripts/activities.py) preserves some geometry. [5e actions](src/packages/fiveActions.ts) give selected radial shapes area handling and route cones to multiple targets. Keep aiming separate from the builder. Six shipped spells have a cone activity.

## What to borrow from Aurora

Reviewed the archived [elements repository](https://github.com/aurorabuilder/elements), its [Wizard XML](https://github.com/aurorabuilder/elements/blob/master/core/players-handbook/classes/class-wizard.xml), [element authoring guide](https://aurorabuilder.com/documentation/anatomy-of-the-element/) and [player guide](https://aurorabuilder.com/get-started/). This is public content and documentation, not a review of the desktop engine. Use the interaction patterns independently of Aurora's rules edition.

| Evidence | Gummer adaptation |
|---|---|
| Grant, select and stat rules can depend on level and requirements | Display the result, condition and source on a progression row. Open the originating page from a sheet total. |
| Wizard uses a tagged proficiency selection with count two and excludes multiclass entry | Use a queried Collection plus typed conditions. Show why a choice is absent when a player searches for it. |
| New choices appear under their parent when prerequisites are met | Add a nested step in place. Preserve focus, scroll and other expanded steps. Summarize completed steps in one line. |
| XML separates sheet presentation from mechanical contributions | Show concise features on a sheet while keeping the full rule in Notebook. Reuse the existing sheet as the preview. |
| Content indexes extend the catalog | Let a campaign-authored compatible subclass join the same query without editing Wizard. Keep package identity and source filters visible. |

## Proposed package boundary

**Rule pages.** Use a progression table with stable row ID, triggering level, scope, operation, target or pool, quantity, condition and destination. Show readable labels and links. Keep simple choices inline. Link a separate page for reusable pools or branching decisions. Use Statistics for scales and Collections for membership. Preserve imported identifiers separately from editable titles.

**Gummer.** Render package-supplied stages, expandable summaries, search, explanations, preview and review. Track the source page, source row, owning component instance and occurrence for every decision. A manual entry can coexist with several grants. Remove only the contribution whose source disappeared. Detect cyclic grants and report the path. Never execute arbitrary page text.

**5e package.** Interpret primary class, expertise, multiclass slot combinations, HP policy and replacement rules. A coded calculation should return its inputs, result and a readable reason. A different package can supply different stages and rules without inheriting a class, level, spell or proficiency requirement.

**Editing.** Keep a single definition for preview and play. An editable campaign copy must supply its own progression rows, with an explicit record of the package origin. Verify that editing the copy changes its preview while leaving the original untouched. For advancement, preview against a revision of the owned page. Recheck permissions and revision on commit, apply once, and flag intervening edits for review. Preserve spent resources, handwritten notes and custom inventory.

## Proposed journeys to validate before expanding

- **I have five minutes to join as Rowan.**
  - I choose guided creation or a blank page from the same chooser. I can defer my name and background.
  - I start with Sage, then Wizard. Arcana and History show their source under already trained. Searching Arcana explains its status.
  - I reverse the order and pick Arcana first. The overlap points to the affected decision. I can replace it or leave it for the GM. Nothing unrelated disappears.
  - I inspect a linked spell, close the builder and reconnect. My choices and unfinished work survive on the same character.
- **I want to advance without disturbing tonight's game.**
  - At Wizard 2, Scholar offers eligible trained skills. I can see why an untrained skill is unavailable.
  - I preview HP and spellbook additions, cancel, then reopen. My live HP, prepared spells and inventory are unchanged.
  - At Wizard 3, I compare Evoker with a campaign-authored subclass. I choose one and confirm twice. The host applies the change once.
- **I want to understand a missing benefit.**
  - I follow a Life Domain spell to its feature and granting level. If a target is missing I see the unresolved source. Removing a grant preserves a spell I learned independently.

**First implementation checkpoint.** Produce an import coverage report and stable reference map. Then demonstrate the Sage → Wizard → Scholar journey with actual editable rule rows. Add an independent Life Domain nested-grant test before extending coverage to other classes. No need to design a full expression language to validate either case.
