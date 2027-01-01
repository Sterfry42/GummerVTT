# GummerVTT TODO

*A VTT for those who miss playing DnD with a pen, paper, and a stack of notecards.*

## 1. Todo list

Keep anything we’d hate to forget here, from a single click to a whole new way to play. Only the builder has a designated place in the queue.

### Next up — Character builder inspired by Aurora

Build a 5e character from a blank page to a playable sheet. Let players browse choices, see what each one changes and return later to level up. Use Aurora as a reference for the experience. Keep the character editable in Notebook throughout.

- [ ] Walk through the existing builder with a first-time player and a returning player. Identify which choices need explanations, prerequisites or an easy way back.
- [ ] Let players browse and compare classes, backgrounds, species, abilities, equipment and spells without losing their place. Show what is granted, what still needs a choice and why an option is unavailable.
- [ ] Preview the impact of a choice on statistics, resources and available actions. Make it easy to inspect the source rule and change a choice.
- [ ] Write choices into ordinary character tables, Statistics and Collections. Preserve manual edits and custom items when reopening the builder or leveling up. Avoid maintaining a separate builder-only character.
- [ ] Playtest a noncaster and a spellcaster from creation through level-up. Pause midway to read a rule, resume, edit equipment in Notebook, then use an action on the tabletop. Record friction in WORKFLOWS.md.

### Rules browser and shared layout

- [ ] **Make panels discoverable.** Add a 40–44 px right activity bar in both modes. Open or focus tools where they already live, including floating windows. Keep it usable when all docks are closed. Offer Add panel beside dock tabs and retain layout recovery in the palette.
- [ ] **Make navigation a panel.** Dock the existing sidebar on the left by default. Let users move, float, collapse and reopen it like other tools. Allow browsing the full page tree or just scenes in either mode. Preserve the chosen filter and expansion state.
- [ ] **Keep panels across modes.** Share panel availability and layout across Notebook and Tabletop within the campaign. Separate each panel’s data source from the center view. Respect permissions and handle missing context inside the panel. Verify that switching modes keeps open tabs, positions and pinned references without creating duplicates.
- [ ] **Run combat from Notebook.** Separate encounter state and turn commands from the rendered board. Keep the encounter’s scene visible in the tracker while browsing unrelated notes. Let a GM advance turns and open sheets without leaving the page. Provide an explicit way to open the scene for map interactions. Test local and hosted play, including player permissions, multiple scenes and ending combat.

- [ ] **Browse rules by topic.** Show collapsible chapters and sections within the selected package. For example, expand Actions to see Bonus Actions and Reactions. Show the chapter once, shorten row labels and distinguish editions where they overlap. Keep ungrouped entries reachable.
- [ ] **Search across collapsed groups.** Match both topic and title, show the section path on results and restore the previous expansion and scroll position when search clears. Make the active Rules filter clear even when the type selector says All entities.
- [ ] **Center search in the window.** Keep the command palette launcher centered across Notebook and Tabletop as either sidebar opens, closes or resizes. Try a full-width header with the Gummer logo above the left rail. Let search shrink before controls overlap on narrow windows.
- [ ] **Check spacing across modes.** Compare title and button alignment, panel gutters, margins and vertical centering in the browser, scene settings, Notebook board preview and Tabletop. Test both sidebar states and narrow widths.

### Scene settings and map alignment

- [ ] **Group scene settings.** Keep name and notes together. Give Map its own section for background import, replacement, removal, grid visibility, opacity, alignment and snapping. Offer alignment immediately after import and when reopening an existing map.
- [ ] **Fit grid to map.** Drag across a known 3×3 area to set cell size and both offsets. Preview across the whole board, nudge the origin, adjust scale and confirm or cancel. Preserve the original image and token positions. Verify snapping and measurements after zooming and reloading.
- [ ] **Align imported maps automatically.** Follow the map alignment decision below. Test explicit grids with margins and changing line colors, faint tiles, conflicting patterns in a furnished bar and images without usable cues. Check manual overrides and reopening a saved scene.
- [ ] **Review scene export.** Consider moving .gum to More → Export board. Test a round trip into another campaign with a background, grid, tokens, art and linked characters. Explain what travels and what needs relinking before deciding whether to retire it.

### Next tabletop feature — walls and lighting

- [ ] **Default to open vision.** An ordinary scene is visible without per-token setup. Adding walls automatically blocks sight beyond them from the player's controlled token. Verify player views, multiple controlled tokens, GM preview and open doorways. Keep lighting optional and define how darkness and light sources interact with walls.
- [ ] **Make walls easy to correct.** Support drawing, joining, splitting, dragging and deleting segments, marking doors, toggling snap and undoing edits. Preview sight from a token while editing.
- [ ] **Suggest walls from the map.** Experiment with long connected boundaries and repeated wall thickness. Show editable candidates before they affect vision. Let GMs accept or reject sections and clear the suggestion. Test the bar counter, tables, windows and door gaps as likely errors.

### UI, commands and recovery

- [ ] **Rebuild the existing interface with shared controls.** Inventory one-off implementations across Notebook, Tabletop, sheets, dialogs and panels. Migrate them to the same base components and remove redundant handlers and styles.
  - [ ] Establish shared button, icon button, menu button and split button components. Accept primary action, secondary menu and optional arrow. Include focus, tooltips, disabled explanations, touch fallback and keyboard access.
  - [ ] Consolidate menus, panel headers, pickers, entity references, property editors, statistic totals, popovers, notifications and confirmations. Reuse existing helpers. Audit light/dark themes, narrow widths and reduced motion.
  - [ ] Standardize typography, spacing, control heights, icons, focus, hover, disabled states and motion. Compare the same control across themes and surfaces.
- [ ] **Fix the double right-click menu.** Reproduce it on a real browser with the board, a token, a block handle, an embedded row, a panel and the top bar. One gesture should produce at most one menu. Check pointer release and the actual contextmenu event independently. Prefer one workspace-level policy. Suppressing native menus across the game surface is fine. Preserve useful text editing and keyboard access.
- [ ] **Dice button.** Left-click rolls. Right-click opens skin, 3D dice and available preferences directly. Provide a small optional chevron and keyboard equivalent. Distinguish personal appearance from roll visibility.
- [ ] **Chat header.** Remove the permanent Right dropdown. Put dock left/right/bottom, float, lock and reset in the panel menu. Keep drag docking and compact collapse/close controls. Apply consistently to other panels.
- [ ] **Johnny Rabbit test.** When acting character and selected token coincide, remove duplicate portrait, Actions and Sheet controls. When they differ, preserve the distinction between actor and selection. Portrait locates, HP edits, AC explains.
- [ ] Route natural entry points through shared commands. Infer actor, selection, item and recipient. Ask only for missing information. Searching for an unavailable action should explain what is missing when safe.
- [ ] Audit right-click actions on pages, rows, columns, cells, blocks, properties, references, tokens, Notecards and dice. Verify Shift-click ranges, Ctrl/Cmd toggles, selected-row right-click, keyboard menus and permission-aware bulk edits.
- [ ] Support turning existing writing into a page with a reference left behind. Verify custom creation from a no-match search, authorized player customization, transfers and source navigation.
- [ ] Distinguish Remove from page, Remove from inventory, Move, Customize and Delete page. Preview drag consequences. Offer undo or repair where practical, preserve drafts and verify layout reset retains Notecards.
- [ ] Explain relevant unavailable commands. Searching for Attack with an unequipped sword should offer Equip when permitted.
- [ ] Preserve unfinished work when opening a reference. Make it easy to find the original after removing a link and to repair a broken sheet lookup.

### Notebook, characters and packages

- [ ] Explore optional typed table columns for numbers, checkboxes, selections, page references, dice and statistics. Reuse property editors and keep freeform writing as the default.
- [ ] Rebuild fresh 5e PCs around Current State (ordinary table), Statistics, Character Features, Inventory and Spellbook, plus optional writing, notes and artwork. Remove duplicated historical fields and summary tables.
- [ ] Keep visible headings and cells as the sheet contract. Extend existing section lookup and lost-binding warnings to new blocks. Preserve deliberate customization. Explain and repair a missing source. Avoid a second hidden role system.
- [ ] Let the builder tailor rows to the character. Omit unused spell levels for noncasters. Show zero remaining slots when exhausted. Replace the opaque nine-level slot encoding with readable rows. Preserve authored additions when leveling.
- [ ] Support scoped Statistics lookups and aggregate exposed contributions across relevant blocks. Keep ordinary tables out of calculations. Handle ambiguous names, cycles, missing values, zeroes, aliases and multiple distinct items.
- [ ] Make total breakdowns navigable. Distinguish a manual base, an adjustment and an exact override. Verify armor, class progression, duplicate grants and custom bonuses.
- [ ] Rework Item starting templates for weapons, shields, armor, potions and magical items. Hide irrelevant fields. Test a Die of Many Things with a roll and an outcomes table.
- [ ] Distinguish reusable monster definitions from named NPCs with persistent state. Verify two goblins take independent damage. Explore promoting a token into a named NPC.
- [ ] Build classes and subclasses from feature Collections with local acquisition levels and choices. Use similar structures for feats, backgrounds, species, proficiencies, spell lists and starting equipment.
- [ ] Make spells readable through casting details, actions, scaling and prose. Keep ordinary rules simple.
- [ ] **Queried Collections.** Build and test a query-driven Collection alongside a manually curated Collection. Let sources include equipped gear, prepared spells, features and innate actions. Show the source of every result.
- [ ] Keep All inventory, Equipped and Armor as tabs over one result set. Let a generic embed display an existing Collection, optionally on a chosen tab. Evaluate replacing the standalone View insertion command with Embed. Keep saved tab settings and avoid needless storage changes.
- [ ] Compare a second example, party inventory across character inventories. Establish duplicate handling, provenance, permissions, recursion limits, refresh and empty states. A derived row should offer Open source. Hiding it must never delete the original.

### Links, instances and Scene Objects

- [x] Support Link and Instance in Collections. Show a small distinguishing glyph with an accessible label. Offer Convert to instance, Duplicate and Promote to page where applicable.
- [x] Back scene placements with a Scene Objects Collection. Keep the table and canvas in sync. Prefer links for existing PCs and instances for generic creatures. Allow explicit choice.
- [x] Exercise two Bandits, customization, independent state, copy, definition edits, hosted saves and in-place promotion in regression tests.
- [ ] Repeat the entire Bandit scenario with two interactive browsers. Check concurrent edits to the same owner, reconnect during edits and recovery from conflicts. Test a legacy placement whose source is already missing.
- [ ] Review cross-Collection movement of custom local columns and splitting stacks that share a single instance. Move currently resets local columns except compatible quantity. Give transfers an instance as one unit.
- [x] Promote a named Bandit without losing board placement or creating a second token. Transfer one of two wands and verify its charges travel with it while Equipped resets.

### Actions and homebrew

- [ ] Have the 5e package interpret visible tables into Activities for both homebrew and imported content. Changing an imported sword from 1d8 to 2d8 should update the roll. Keep unsupported rules readable and manually resolvable.
- [ ] Show Drain, its description, originating wand, Inspect rule and Roll on Steven’s sheet. Confirm only that wand spends a charge. Keep a shared spell slot pool on the character.
- [ ] Explore whether linked rules can suggest relevant columns or defaults without requiring schema setup. Test Slash and Two-handed Slash sharing Melee Attack with different damage.
- [ ] Print test — could someone play from Steven’s page, the wand and the rule with physical dice?
- [ ] Reuse src/actions.ts discovery for action availability. Preserve the actor, originating membership, target and resource context. Two swords can offer the same move. One sword shown in two tabs must not offer it twice.
- [ ] Provide an optional live Available Actions reference in Notebook. The sheet, command palette and token menu should work even if the reference is removed. Revalidate costs and eligibility on the server.
- [ ] Translate Foundry activities, grants, progression, outcomes and targeting into the same editable primitives used by homebrew. Preserve provenance, expose unsupported rules for manual resolution and keep licensed artwork local.
- [ ] Compare hand-authored and imported weapons, shields, potions, spells, feats, classes and monsters. Record where only imported content gets automation.

### Spell targeting and area effects

**Playtest — Cone of Cold.** On my turn I right-click my character, choose Spells → Cone of Cold and aim a translucent light-blue cone from my token. As I rotate it, the measured area and highlighted creatures update together. I can see who will be caught before I cast.

- [ ] Inspect existing targeting, distance and area helpers before adding geometry. Let spell definitions specify shape, origin, range, direction, length, radius, angle or width, units and valid targets as applicable.
- [ ] Support caster, selected token and picked-point origins. Start with cones, then lines, circles or spheres, cubes and other package-defined templates.
- [ ] Preview the footprint, direction, distance and affected tokens while moving the pointer. Keep ordinary selection separate. Include a non-color cue and an accessible way to aim and confirm.
- [ ] Define edge inclusion for large tokens, diagonals, gridless scenes, friendly fire, caster inclusion, walls, elevation and cover. Document what remains a GM ruling.
- [ ] Cancel with Escape without spending a slot or losing prior selection. Confirm once. Resolve current positions, authorization, saves, damage and cost once on the host. Never reveal hidden creatures through previews, counts or chat.
- [ ] Verify movement during aiming, changed actor or turn, unavailable slots, reconnects and repeated confirmation. Reuse targeting from the sheet, palette and token menu.

### Ideas for later

- [ ] **Secret Snake command.** Show it only in the command palette while in Tabletop with a scene background. Hide it in Notebook and on scenes without a background. Reuse the snake and apple sprites, sprite logic, a few animations and basic movement, eating and growth from Snake for the Modern Gamer. Play directly on the board with the background edges as walls, tokens as obstacles and a small score display.

- [ ] **World maps.** Pin locations to a persistent map and open their pages or scenes.
- [ ] **Graph view.** Explore connections between campaign pages and zoom in on a single page’s neighbors.
- [ ] **Encounter prefab pages.** Prepare a reusable cast and layout, then drop it into a scene with fresh token state.
- [ ] **Roll tables.** Roll directly on a Notebook table, highlight the result and optionally share it in chat. Try the Die of Many Things.
- [ ] **Gummer Wrapped.** Give the group a campaign retrospective with memorable rolls, favorite spells and improbable streaks.
- [ ] **Optional achievements.** Try “We Had a Plan” for abandoning the plan before the first round ends.
- [ ] Explore Notecard sets, interactive previews, shared handouts and scratch notes that can become pages.
- [ ] Explore visual sheet and package authoring so a GM can build a custom presentation in Gummer.
- [ ] Give McGummer contextual help and small, optional reactions to workspace activity.

### Follow-up and verification

- [ ] Run npm test and npm run build. Record baseline failures separately from regressions. Check a fresh local campaign and a hosted GM/player pair.
- [ ] Create WORKFLOWS.md and verify the existing README link. Write findings as each workflow is exercised so the next interruption costs less.
- [ ] Verify the new structural Database and contextual Collection pickers, row selection, movement, transfers, reset layout, optional /Subpages and /Table of contents. Keep the explorer as the default way to locate children.
- [ ] Trace a custom ring granting +2 AC through Notebook, sheet, Notecard, token and a hosted attack against its wearer. In src/statistics.ts package metric rows currently bypass generic aggregation. Resolve each contribution exactly once, including after unequipping.
- [ ] Verify one complete weapon attack and spell cast after switching actor, scene and equipment. Replace stale “unknown action” failures with a useful explanation and refresh.
- [ ] Retire obsolete development-only migrations, legacy inventory and name lookup branches, obsolete pins and redundant tests where a canonical replacement exists. Keep current saves, import/export, external translators and clear incompatible-version errors. Never silently reset a campaign.
- [ ] Reconcile README, DESIGN, ARCHITECTURE and WORKFLOWS with verified behavior. Keep the opening pitch.

### Workflow audit and playtests

For each story ask “I want X. I would try Y. What do I see? How do I finish? How do I recover?” Compare visible controls, right-click, palette, keyboard and drag where natural. Record evidence separately from disposition. A confusing outcome may be an accepted tradeoff. No quota for negative stories.

| Story | Exercise | Watch for |
|---|---|---|
| INV-01 | Player creates the Die of Many Things from Inventory. GM moves it into Campaign Items. Player customizes or gives it away. | Lost access, broken link, accidental global edits, duplicated stack |
| PC-01 | Create McGummer in the builder and Timmy manually. Leave mid-build to read a subclass. | Lost progress, missing vs zero fields, overwritten choices |
| STAT-01 | Equip an amulet granting Health +2 and Strength Save +1. Filter it out, then unequip it. | A visual filter changing mechanics, HP vs Health mismatch, double bonuses |
| PAGE-01 | Turn session prose into a merchant, stock inventory, place a token, transfer a sword. | Rewriting content, unclear location or ownership |
| PLAY-01 | Aim Cone of Cold, cancel, then cast through a different entry point. | Wrong actor, hidden target leaks, double spending |
| UI-01 | Rearrange panels, pin references, close Chat and reset the workspace. | Lost cards or unreachable controls |
| REC-01 | Remove an embed, a membership and a source in separate trials. | Unclear consequences or no recovery path |

- [ ] Extend coverage to onboarding, hosting and joining, role changes, search, navigation, boards, scenes, events, shared permissions, recovery and offline use.
- [ ] Record observed friction, accepted tradeoffs, defects and verified fixes in WORKFLOWS.md. Keep untested hypotheses clearly marked.

## 2. Design decisions for open work

Keep agreed directions here until the work ships. Then move lasting guidance to DESIGN.md or ARCHITECTURE.md and remove the planning note.

### Map alignment on import

Make a new map playable immediately. Analyze the original image locally, before drawing the board grid. Apply the best available fit without a confirmation dialog. Distinguish a detected grid from a suggested scale in the UI.

1. **Detect a drawn grid first.** Look for repeated horizontal and vertical edges across regions, allowing changes in contrast, gaps and margins. Estimate fractional cell size and independent X/Y offsets. Check half and double spacing before choosing.
2. **Infer a playable grid when lines are absent.** Use recurring distances and long architectural edges to generate candidates. Compare nearby scales and offsets. Favor boundaries along walls, clear cell centers through corridors and doors, plausible object spacing and few awkward partial squares. Treat repeated furniture or tile patterns as evidence with multiple possible scales. Image dimensions alone should not decide the fit.
3. **Keep the result easy to override.** Show a temporary grid size summary with Adjust, Smaller, Larger and Remove grid. Cycle plausible scales, including half and double. If evidence is weak, use a provisional default and surface calibration. Let the GM mark a 3×3 area or draw a known distance such as five feet, then optimize the origin and allow fine adjustment. Keep the image and tokens fixed.

Save the chosen spacing, offsets, visibility and snapping. Respect manual edits on reopen. Offer realignment explicitly for existing scenes. Reuse edge analysis for future wall suggestions, with GM review before any suggested wall blocks sight.

### Character builder and page layout

The builder writes the same notes a player could author by hand. Use an ordinary Current State table, a Statistics block and separate presentations of Character Features, Inventory and Spellbook. Keep the spoken distinction between “I have no spell slots” and “I spent my last slot” visible by omitting irrelevant rows and showing exhausted pools at zero.

### Shared interactions

Give a button a primary action, optional secondary menu and optional arrow. Left-clicking the die rolls. Right-clicking it opens preferences. The arrow and keyboard should reach the same menu. Route each path through shared commands so permissions, costs and recovery agree.

### Two kinds of Page Link

**A Link borrows a page. An Instance carries a copy. A Page has a home of its own.**

| Kind | What opens | What happens when the original changes |
| --- | --- | --- |
| ↗ Link | The registered source page | Edits appear everywhere it is linked. |
| ⓘ Instance | An editable snapshot embedded in this link | Nothing. Existing instances keep their own content. |

An instance can remember its origin for provenance. It remains usable if the original disappears. Copy the owned document, including notes, state, blocks and Collection memberships. Ordinary references inside that copy still point to their shared definitions.

**No links to instances.** An instance has an internal identity for editing, targeting and synchronization. It is findable within its owning Collection, but has no independent page address, explorer entry or global search result. Promote it before referencing it from elsewhere.

#### Scene Objects

| Name | Page type | Position (local) | Health source |
| --- | --- | --- | --- |
| ↗ Steven Rabbit | 5e Player Character | 5, 17 | Steven’s page |
| ⓘ Bandit | 5e Generic Character | 4, 17 | Embedded document, 15 HP |
| ⓘ Bandit Captain | 5e Generic Character | 8, 12 | Embedded document, 31 HP |

Position and visibility belong to the placement. Give the captain 16 AC and a linked +1 weapon without changing the Bandit definition. Changing the definition later affects future snapshots only.

- **Convert to instance** snapshots the linked page in place and retains local columns.
- **Copy and paste** preserves the kind. A copied link points to the same page. A copied instance starts with the current customized content and gets independent state and fresh membership identities.
- **Promote to page** gives the embedded document a registered home and replaces the instance with a live link in the same row. Preserve position, visibility and other local values.

### Queried Collections

Use the Statistics source picker pattern. Sources determine what can contribute, conditions determine eligibility, and tabs present the results. Filtering a tab must never unequip an item or change a bonus.

### Author abilities in ordinary tables

**The VTT orchestrates the notes.** A table describes something, a Database organizes pages, and a Collection associates pages. A rule link in a cell still leaves the row as ordinary information about the item.

Use an ordinary **Abilities** or **Attacks** table on the source page. Link a Rule page for reusable instructions. Keep Activities as the internal mechanical representation and Actions as runtime offers discovered by the package. Skip a dedicated Actions block and mandatory Action pages.

#### Worked example — Steven and the Wand of Wanding

Steven’s Inventory Collection holds a wand instance with **2 charges remaining** in its own document. Equipped is local to the Inventory entry. The wand page exposes **Strength +3** through Statistics. Its Abilities table contains this row.

| Name | Description | Rule | Range | Amount | Cost |
|---|---|---|---|---|---|
| Drain | The Wanding graces you, curses them. | Life Steal | 15 ft | 3d6 | 1 charge |

Life Steal links to a Rule page explaining the Wisdom save. On failure, the target takes damage and the wielder heals by the damage dealt. For this example assume a three-charge capacity and one charge per use.

## 3. Parked items

Keep unresolved questions and alternatives here until a real workflow gives us a reason to choose.

### Separate storage for character Collections

Do Features, Inventory and Spellbook need independent Collections? Current groups share one PC database. Try adding a backpack, a stolen spellbook and temporary effects with independent conditions and schemas.

### Effects, resources and advanced rules

- Can existing state tables and Statistics cover changing resource pools? Revisit a Resource block if a concrete workflow falls short.
- How should a conditional modifier such as Sneak Attack affect an existing attack? Explore temporary effects and shared costs before introducing a generic effects engine.
- How far should users be able to automate a Rule page? Compare written instructions, package-defined behavior and editable sequences of conditions and effects.
