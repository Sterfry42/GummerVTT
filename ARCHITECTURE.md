# Gummer architecture

This document describes the running application. Compatibility notes and longer-term design choices are marked separately. Update this guide alongside meaningful changes to ownership, rendering, package contracts, synchronization or storage.

## Runtime and entry points

```text
index.html → src/main.ts → Workspace → Notebook editor and database views
                               │     → Tabletop scene, sheets and combat
                               │     → shared panels, chat and Notecards
                               │
                    local IndexedDB or hosted writer
                                          ↕ /live
                             Fastify → campaign projection → SQLite + assets
```

- The browser loads TypeScript modules through Vite. Package imports register types and actions. `start` in `src/main.ts` routes HTTP visitors without a campaign to the account lobby. A campaign URL starts the hosted client. File URLs and `?offline=1` use the local collection in `src/home.ts`. Campaign startup indexes the bundled library and initializes the shell, chat, actions, shortcuts and preferences.
- `Workspace` in `src/storage.ts` owns the working page, document and board maps, schema, navigation and pending writes. The hosted adapter in `src/hosted.ts` supplies a writer and applies server snapshots. It can operate with only the visible subset of the tree.
- `render` in `src/main.ts` tears down the previous panel manager and view, preserves document scroll, then mounts a board, database or editor. `chromeUI` updates navigation and controls without remounting the editor. `follow` opens a document and locates a block by ID. `revealEntity` routes to the active board’s sheet handler when available.
- `src/editor.ts` converts between stored JSON and Tiptap nodes, registers extensions and mounts block views. Editor updates encode the document and commit its page. Embedded boards use the inline path through `mountBoard`. Dispose editor and embedded views when replacing a pane. Avoid resetting selection on unrelated remote updates.
- `src/tabletop.ts` manages controls, scoped shortcuts, board synchronization, undo and disposal. `src/view.ts` draws a Phaser scene and keeps camera, gestures, selection and decoded images local. `src/model.ts` validates portable board data and handles positions and movement without a DOM.
- `server/index.mjs` starts Fastify, serves the production client, handles campaign creation and live rooms, and persists authorized changes even without a GM browser. `server/dev.mjs` starts a backend on an available loopback port and proxies API and WebSocket traffic through Vite.

## How Gummer objects fit together

The tiers describe dependencies. They help decide where a fact belongs and which code should understand it. A single document can use several tiers. These labels have no effect on serialization.

| Tier | Responsibility | Examples |
| --- | --- | --- |
| 0 · Values and content | Record information and give it structure. | Text, numbers, images, headings, paragraphs and ordinary tables. A block can have an address without needing its own page. |
| 1 · Pages and page links | Give a thing an identity or refer to it. | A page has one structural home and can contain child pages recursively. Links can appear in many places and can point to a particular block. Embedding content leaves its source in place. |
| 2 · Organization | Group pages or references. | A Database organizes pages through the hierarchy. A Collection groups links. Its entries can carry local values such as quantity or equipped state. A saved view controls how the group appears. |
| 3 · Derivation | Compute information from source values, relationships and configuration. | Statistics totals, contribution breakdowns, a table of contents and a Subpages list. Preserve the inputs so the results can be rebuilt. |
| 4 · Interpretation | Give the notes meaning in a game and let people act on them. | Packages interpret document fields and relationships. Sheets present that information, providers discover available actions, and execution can update state or record an outcome. |

**A table describes something. A Database organizes pages. A Collection associates things.** A rule link in an attack table is still a cell in a row describing the attack. Use a Collection when the relationship itself matters, such as a character carrying two copies of the same item.

### Following one change through the tiers

McGummer checks **Equipped** on a shield in Inventory. The checkbox belongs to his Collection entry. The shield page supplies the armor bonus. The 5e package determines whether it applies, and the calculation produces AC with a breakdown. The sheet can display that total and an attack can use it. Hiding the row in a tab leaves the shield equipped. Unequipping it changes the input and the total can be recomputed.

Keep these dependencies narrow. A table editor can edit a number without knowing what armor means. A package can apply game rules without requiring a second editable character record. A token still owns its board placement, and chat, events and workspace preferences retain their own lifetimes.

See [the backlog](TODO.md) for proposed extensions, including optional fields suggested when linking a page. The implementation details below describe the current storage model.

## Information model

| Concept | Current representation and lifetime |
| --- | --- |
| Campaign | A rooted tree headed by a `core.campaign` page. A local workspace can hold multiple roots and ungrouped pages. A hosted world has its own ID, membership, permissions and campaign snapshot. |
| Page | Stable ID, parent ID, title, type, properties, audit metadata and revision. Optional database, cover, token style, board ID and provenance live on this record. Documents are keyed by page ID. Moving a page changes its parent. Deleting a subtree deletes its contained pages. |
| Block | A JSON node in a document. Addressable blocks have IDs in attributes. A heading’s range ends at the next heading of equal or higher rank. References can carry both object and block IDs. |
| Type and template | Registered types identify default views, suggested or expected sections, inheritance and optional sheets. Saved workspace templates capture document structure and field keys. Instantiation assigns fresh block IDs and can reference the same embedded resources. Retyping preserves prose and can seed required sections. |
| Database | A page with a default creation type, membership settings, explicit entries and named saved views. New databases use direct children plus explicit links for the children source. Legacy databases can include nested descendants. Other scopes include all visible workspace pages or descendants of another page. |
| Owned Collections | A Page can own a primary database and several explicit Collections under stable keys in `page.collections`. Each has its own entries, local fields and views. New 5e grants use `collections.grants`. Older grants in the primary database remain readable and editable. Ordinary Notebook Collection embeds still reference child pages. |
| View | A saved selection of source, layout, columns, rules and sort. Rules are combined. Tables and galleries present the resulting pages. Removing a view or embed leaves sources intact. Selected view is a layout choice. |
| Entity | A page with a sheet presentation. `sheetFor` in `src/entities.ts` checks registered sheets and falls back to template fields. Entity Browser searches across collections. Change a page’s database membership without changing its identity. |
| Scene and board | A scene page references a separate board by ID. A board has a background, grid and token list. Board embeds point at this state. Sizes and offsets affect snapping, while token centers stay in world pixels. |
| Token | A board-owned placement with an ID, location, appearance and optional target reference. A standalone marker can acquire a link. Scene Objects projects these placements as Collection entries. |
| Package | A code registration with a stable ID and version, types and optional presentations, actions, commands and dice. Campaign settings record disabled packages. Library entry IDs are separate from campaign page IDs. |
| Workspace | Local navigation history, tabs, active views, panel placements and card preferences. `enterCampaign` restores navigation for a campaign and `changePerspective` swaps navigation between Notebook and Tabletop. The two modes use the same page and board maps. |

### Links and owned documents

`src/instances.ts` copies a page, its document and every owned membership recursively. A row stores its own values and either a live source ID or an embedded document whose internal ID serves as the row source. Snapshotting remaps self-bound Collection views and Statistics sources. Ordinary references keep their targets. Promotion detaches the embedded document and registers the same ID. Exact document lookups support contextual editors and Notecards. Iterating the workspace maps only yields registered pages.

The root page or board is the persistence and conflict boundary. Player edits follow ownership through embedded entries. The server validates nested documents and memberships and projects visible data recursively. Token IDs identify placements independently from the page or instance. Scene Objects derives its rows from the board, with the token ID as row ID. Token properties and quantities retain the existing sheet projection for board consumers. Legacy tokens acquire their source blocks on load when the source is available, retaining their encounter values. Older saves cannot recover historical prose that was never recorded.

The basic types and tree operations live in `src/packages/registry.ts`. `src/catalog.ts` resolves membership, property display, search, references, backlinks and type choices. `src/collections.ts` mounts editors, filters and saved views. A Standard campaign outline adds Summary and nested Player Characters, Campaign Pages and Sessions databases. An embedded database view can be removed independently of the child page.

## Where information belongs

**Implemented.** A page owns intrinsic facts such as an item’s name and weight. Shared field definitions come from the workspace schema. Rename one and every view using that ID sees the change. Text, numbers, dates, checkboxes, selects, tags and relations can describe pages. A view chooses which columns to show. Relation quantities are keyed by source, relation and target. Membership IDs distinguish individual links to pages. Backlinks, search hits and visible rows are derived from visible records.

**Character example.** A character page can hold prose, Portrait and Token image blocks, Attributes and State tables, inventory and a Player Notes child database. A PC’s linked placements read health from that same character. A generic wolf placed twice gets separate encounter state through `bind` and `sheetData`. Damage one wolf and the other keeps its health. Promotion writes a named campaign page and relinks the placement. Undoing board placement can leave the new page intact. A definition card never resolves an arbitrary token’s HP.

**Equipment example.** A rope’s unit weight belongs to its definition. Link it twice for two holdings with separate counts. Make an independent copy for an enchanted rope. A reusable wolf can still be placed twice with different wounds. Generic and Standard sheets use `src/sections.ts` and `adjustItem` for their original inventory blocks.

## Database entries and resolution

Version 2 uses entries and localFields. New records omit the obsolete members array. Nonempty legacy arrays and unknown versions are rejected. IDs are scoped to their database. Each entry has a source and a map keyed by local field ID. `queryRows` in `src/catalog.ts` combines explicit memberships with automatic candidates. An automatic row gets a deterministic identity and only stores a record on edit. Moving out of scope hides that state. Removal excludes the source from automatic inclusion until linked again. Workspace and descendant queries restrict candidates to their scope. The default children query includes explicit links.

Rules, sorting and search read a temporary projection. Page edits target the original page. Local edits target the database owner. The `calc.` namespace exposes read-only sheet values, including document fields and derived statistics. `src/entryUI.ts` handles local editors, linking, copies and drops. Embedded blocks point to a database page ID and saved view ID. A duplicated subtree remaps campaign sources, local relations and embedded references. Qualified package keys remain external.

The resolver receives the visible page map and package lookup. A missing stable reference stays unavailable. Use **Replace source** to relink it with the existing local values. The package reads one hop of component definitions and the explicit grant list. It never recursively evaluates another character or follows arbitrary links. No linked definitions are stored on a Notecard.

## Structural Databases and contextual Collections

The page parent defines the structural home. New Database children appear through the hierarchy. The picker and drop target share a confirmed move with an ancestry check. A Collection sets explicitOnly and adds references. Repeated entries keep different IDs and local values. Both reuse saved views, gallery and table renderers. Existing mixed databases can still display their explicit entries. Customize redirects one entry to a copied page. Give to checks stack size and local field compatibility, clears equipped, prepared and attuned flags on receipt and queues both pages in one workspace commit. Hosted patches check access, references and base revisions before publishing. This is an editor operation between writable collections. It does not enforce a separate trading economy.

## Structured blocks and commands

[UI.md](UI.md) defines component and interaction conventions. The DOM layer in `src/commands.ts` binds permission checks, presents menus and supplies searchable overflow. The palette ranks bound leaf commands in `src/palette.ts`. Gameplay commands invoke the same action resolution path as sheets. The shell provides interaction context to package providers without persisting actor or targeting state. `src/entityUI.ts` shares the standard sheet renderer between dockable board panels and off-board dialogs. Independent instances receive board-specific save hooks.


The Tiptap nodes in src/structured.ts render optional Subpages, Table of contents and Statistics blocks. Only Statistics participates in calculations. Its document attributes store row IDs, names, base numbers, optional package metric keys and source descriptors. A source holds a page ID and optionally a block ID or character group, a local checkbox and a quantity flag. src/statistics.ts walks visible documents, matches normalized names, limits traversal and reports missing sources and cycles. It deduplicates repeated paths to the same membership and block. Aggregates adjust the base. Count counts matching inputs. Package metrics use the existing sheet calculation hook. Generic totals are readouts and do not change action rules. Notecards track source dependencies. Statistic columns select the first matching row per original page.

Server workspace validation checks row and source shapes. Player projections replace inaccessible statistic references with opaque positional placeholders. On save the server resolves a placeholder only against the previous block and checks newly supplied page references. Calculation results are derived on read.

The palette and page menu resolve contextual actions in src/commands.ts. Row selection tracks membership IDs in src/rowSelection.ts. The overflow and right-click menus share entry operations. The nearest editable boundary distinguishes embedded controls from writing. Shift preserves browser handling. Reset clears campaign panel placements and reopens the sidebar while preserving Notecard records.

## Character composition

Character Features, Inventory and Spellbook are logical groups derived from source type by groupFor. Saved views record a group independently of user filters. Newly created PCs embed a view of each group and a Statistics block with package keys. The groups share a schema and authorization boundary. A 5e PC is both a document and its own explicit-only database. This keeps the page, membership, authorization and revision together. A separate Player Notes database stays independent. `src/packages/components.ts` installs views and interprets the package’s reserved local IDs. `readBase` reads intrinsic document values. `readSheet` applies the type’s composition hook and attaches a transient calculation model through a weak map. A calculation records its value, contributions, source references and warnings. `fiveMath.ts` and `pc.ts` share proficiency, modifier, training and resource rules. Class grants use the individual class level and imported identifier. Repeated grants are deduplicated by definition ID.

## Worked example — McGummer's deck

This illustrative deck can include homebrew definitions. Start with a character page and a database of references. The Type column comes from the linked page. Level, Equipped and Prepared belong to each entry.

| Page | Type | Level | Equipped | Prepared |
| --- | --- | --- | --- | --- |
| Ranger | Class | 5 | | |
| Baker | Background | | | |
| Lucky | Feat | | | |
| Shield | Armor | | Yes | |
| Cure Wounds | Spell | | | Yes |

Notebook can show the whole deck or embed separate views for identity, inventory and spells. Tabletop can present the same entries as a sheet, equipment slots and spell cards. A builder guides the player through creating these relationships. The character must still work after the builder closes.

### What happens when McGummer equips a shield?

1. Checking **Equipped** in Notebook and using the equipment slot in Tabletop change the same entry. Another character who references Shield is unaffected.
2. The package reads the character's designated rule sources. A shield mentioned in a journal entry contributes nothing. Filtering the shield out of a view has no mechanical effect.
3. The package decides which bonuses apply and how they stack. Calculation details show each contribution and link back to its source. With base AC 12 and a shield bonus of 2, the sheet shows 14.
4. The sheet, action preview and hosted resolution use the same rules. The server checks permissions and resolves shared actions against authoritative state.
5. Unequipping the shield removes its contribution. Recomputing from the inputs returns AC to 12, even after saving and reopening the campaign. A manual override remains identifiable and removable.

The same pattern covers **grants** (what a page gives you), **modifiers** (what it changes) and **activities** (what it lets you do). Follow explicit mechanical relationships. Packages should handle repeated sources and circular grants deliberately.

McGummer’s Inventory and Equipped views both point to his page. Checking the shield changes only `local.equipped` and commits that revision. The calculation uses the first equipped suit and first shield, warns on conflicts and respects a manual base. Changing the shield definition also affects the next read. Mounted database views refresh on property updates. Card updates check changed IDs against the referenced page and its entries. Hosted snapshots refresh or remount affected presentations. Incoming actions rediscover the available sources. A weapon action includes the entry and source IDs, so removing or replacing the weapon invalidates a stale request. AC feeds attack verdicts.

**Compatibility and recovery.** A pre-composition 5e PC without an explicit database now fails workspace open and hosted import. Name-based reconstruction of class and spell entries and creation of migration backups have been removed. Keep a backup and open the original in the previous development build to convert it before exporting. Empty membership placeholders are accepted. Standard character conversion still carries inventory into the new type. Older board and Notecard migrations remain supported.

**Authority.** A database editor can change entries. Its owner or GM manages schema and saved views. The source page has its own access check. `server/membership.mjs` validates local schemas, references and values during patches. Restricted definitions resolve against the player projection and unavailable rows conceal their values. The server rebuilds actions using the actor’s permitted documents and enabled packages. Local play has no multiplayer ACL.

## Documents, references and panels

The document-backed contract is in `src/sections.ts`. `readSheet` reads named sections and rows by trimmed, case-insensitive visible text. A designated table stays canonical. An unbound heading uses its first direct table. Removing a designated table leaves the value missing. For example, `query(doc, "character.attributes.dex", definition(page).sheet)` reads Dexterity. `writeSheet` updates bound values and inventory. Renaming State to Vitals can break a sheet binding even when a stable heading card continues to work. Structural warnings can be dismissed for a page and restored from page settings.

`src/references.ts` provides the page drag format and hover previews. Use `/` for blocks, `/board` for a scene board, `/embed` for a board reference, `/database` for a new collection, `/link` for a saved view and `/table` for plain cells. Mentions, board and database embeds, token targets and relations contribute to backlinks. Copy a reference into Quick Open to navigate or into editable prose to link. A duplicate subtree receives new page identities and remapped internal references.

`src/panels.ts` owns tab grouping, active order, collapse, float geometry, locking and placement. Campaign panels follow the campaign. Context and view panels can keep per-page placements and be pinned across scenes. The scene navigator’s sidebar control is separate. `src/entityUI.ts` maintains sheet windows keyed by instance or page, reuses an existing window and restores eligible sheets. `src/character.ts` supplies the detailed 5e folio. `src/commands.ts` and `src/palette.ts` combine applicable package and workspace actions for menus and keyboard navigation.

### Notecards

- `src/notecards.ts` owns card identity, order, migration, section resolution and preview fields. The array under `layout.notecards` is keyed by user and campaign scope. Hosted layout storage is already isolated by membership. Records contain a card UUID, page or qualified library ID, optional block ID or legacy heading, width and height units, folding and optional ordered field IDs. No resolved title, artwork, health or document is copied into a card.
- `src/notecardUI.ts` mounts a single campaign panel in either workspace. Its picker uses catalog search and library lookup. Drops reuse the page payload. A separate card drag moves an existing card. The grid in `src/notecards.css` clamps spans to the available column count. Keyboard commands in the overflow menu change the same preferences. Duplicate detection compares sources, while explicit duplication copies presentation settings into a new card.
- The renderer rechecks the current campaign and authorized page, rejects board-only shells, and obtains library entries through enabled-package lookup. A missing reference remains removable. Document sections use the exact block ID when present. Text-only references resolve the first matching heading. The read-only Tabletop dialog shows section or page text, tables and tasks. Entity cards use the sheet handler and library cards use the package browser.
- Page commits and deletions notify the mounted collection. Hosted updates use the authorized page set and revision changes or remount the workspace after structural changes. Disposal clears the callback and dialog. Camera movement and selection do not drive card refreshes. Closing the panel preserves the records. The full folio uses an Add command because its modal blocks drops outside it.
- **Compatibility.** On mount, legacy `layout.pins` migrate in array order. Offline pins belonging to another known root wait for that campaign. Existing folded panel state takes precedence over the pin flag. Resolvable heading names upgrade to IDs. Consumed pins and matching individual placements are removed. Old per-panel geometry has no equivalent in the shared grid. A lost stable ID stays missing even if a heading is reused.

## Packages and rules

The registry rejects duplicate IDs. Standard and Tabletop are registered in `src/packages/registry.ts`. `src/packages/revised.ts` registers 5e Revised and extends core types. Parent relationships and replacement policy affect matching and creation menus. Disabling a package hides its library and creation choices while retaining existing pages. This is compiled registration. Adding a package requires loading trusted code in the appropriate entry points.

For a new presentation, start in `src/packages/sheets.ts`. Keep stable field IDs and specify the group, fields, initial values, optional health pair, placement, inventory and notes behavior. A package can override an existing type through `presentations`. A custom `render(host, page, save)` replaces the body and must call save after edits. `open` can supply a dedicated presentation. A sheet’s optional `notecard(data)` supplies ordered field IDs, formatted values or derived details. Keep executable hooks out of serialized templates. Library entries can provide a read-only preview source and restrict available fields to supplied data.

`src/library.ts` indexes qualified entries. `src/fiveUI.ts` decompresses `src/packages/revised.txt`, registers searchable groups and materializes records on demand in a separate workspace. Campaign customization makes a new page with a source key. Placement in `src/placement.ts` searches for a matching semantic key and type before importing. Adding a library card never calls the campaign copy operation.

Use **Build 5e character** in the command palette to start a 5e page. Browse Libraries as read-only databases in Notebook or searchable lists in Tabletop. Drag a monster onto the board to create a campaign copy. Drop spells and items on the floating 5e player character panel. Choose **Open character sheet** from Notebook or a Tabletop entity window. Advance edits class memberships and resolves available Foundry ItemGrant records. Enter final scores, then tick the skills and saves that use proficiency. Configure maximum slots under Spells. Damage uses temporary HP first. Check HP, AC, equipment, resources and spell slots manually. The builder uses the fixed hit-die average for starting levels above one. Subsequent advancement preserves edited HP. Linked spells use qualified or campaign IDs. Class restrictions are manual. Readied attacks, automatic choices, multiclass spell progression and effect automation are outside this preview.

## Play and automation

`src/actionUI.ts` resolves the actor and action picker. `src/actions.ts` discovers enabled providers, qualifies their local IDs and validates requests. A provider receives an actor, optional token, board, event and page reader. Return targeting, availability and a plan of roll steps and optional resource changes. Both runtimes need the same rules. See `src/standardActions.ts`, `src/packages/fiveActions.ts` and `src/packages/pc.ts` for activities, proficiency, skill bonuses, temporary HP and slot tracking.

Players act as their active character. GM control is resolved by the scene-local Acting object in `src/acting.ts`. It tracks an explicit token override and the event, round and current participant. The hosted GM projection derives player control from token assignments and campaign member access. Right-clicking a target keeps your actor. Use **Act as** to start from a different token or select several tokens for group commands. Instances can share a source page while keeping separate HP.

- Right-click a target and choose **Attack**, **Cast spell** or **Use item**. You can also start on the actor, on a sheet or in the command palette. Pick a token on the map or from the target list. For multiple targets, select each and choose **Continue**. For circular areas, choose a center. Escape cancels.
- Search by name or category. Use arrows and Enter to choose, the star for favorites and the circle for a default melee attack. Recent choices and favorites stay in this browser per player and character. Hold Shift or check **Configure before use** to review modifiers. Select an available spell slot to upcast.
- In running combat, drag a participant over an opposing participant to preview a melee attack. Release to review before executing. The attacker stays put. Shift-drag forces movement. PCs default to party and creature instances to hostile. The GM can override this with **Set allegiance**.
- Choose the audience in Chat before acting. The hosted server checks control and visibility, reconstructs the action from enabled packages and rolls the dice. The GM can approve full or half damage or healing once per recipient. Resolve saves and situational effects before applying. **Roll again** is a new action and can spend another slot.

`src/events.ts` models combat participants, initiative, rounds, transitions and reconciliation when tokens disappear. `src/tracker.ts` supplies the controls. Players can roll eligible initiative and end their turn. The GM can set scores and manage participants. Token selection, temporary action recipients and the active combatant are distinct. The board stores chosen IDs only during an aim interaction. Signed HP input adjusts a value and unsigned input sets it. Movement previews are transient.

`src/dice.ts` parses expressions and resolves rolls. `src/tray.ts` and `src/throw.ts` present them. Hosted rolls use recorded faces. Packages can register numeric dice with `dice: [{ sides: 30, label: "Fate d30", shape: 20 }]`. Enabled packages add tray shortcuts. The existing parser supports 2 through 1000 sides. The optional visual shape uses a d4, d6, d8, d10, d12 or d20 mesh and does not change roll probabilities.

`src/chat.ts` presents messages, references, dice, actions and event history. Both local and hosted feeds retain up to 500 entries. The server filters the feed by audience. Offline chat uses local storage. Chat accepts `/roll` and `/r`. Appearance, sound and roll animations are presentation choices. McGummer’s activity is local and his optional short anvil sound lasts one session.

### Board controls

| Action | Control |
| --- | --- |
| Select | Click a token or drag a rectangle from empty space. Shift-click toggles and Shift-drag adds. Click empty space to clear. |
| Move | Drag a token or a selected group. Escape cancels. All members must be movable. Undo reverses the group move together. |
| Keyboard selection | Use [ and ] to cycle, Shift with brackets to add, Ctrl+A to select all, Shift+F10 for the menu |
| Focus | G frames the selection. Shift+G centers at the current zoom. |
| Pan | Right-drag, middle-drag, Space + left-drag or hand mode |
| Zoom | Wheel, pinch or +/− |
| Select, pan, measure | V, H, M |
| Edit | Double-click a token or click its row |
| Snap | S toggles, Alt-drag bypasses once |
| Entity Browser, duplicate, delete | T, Ctrl/Cmd+D, Delete |
| Undo, redo | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z |
| Flip selected token | F |
| Recenter | Shift+F |

For repeated placement, hold Shift or select Repeat. Escape cancels. Dragging a portrait file onto the board makes a marker. Create or assign a character afterwards. Map uploads support PNG, JPEG and WebP.

## Multiplayer and authority

1. `server/accounts.mjs` manages accounts, cookie sessions, memberships and one-time invites. A server administrator manages accounts and worlds. Campaign roles are GM, player and spectator. Membership IDs carry ownership across account migration. See [HOSTING.md](HOSTING.md) for recovery, proxy and invitation procedures.
2. The client joins a world over `/live`. `server/world.mjs` resolves inherited grants, explicit denials, ownership, control and board visibility. `project` filters pages, strips GM sections from player documents, limits schema and feed visibility and omits hidden tokens. A presented board can be represented by a board-only scene shell. Scene notes require page access. Preview sessions are read-only.
3. `server/party.mjs` manages claiming or activating a PC and placing the party when a scene is presented. `server/workspace.mjs` validates batches and revision bases. The host checks permissions on actions, moves and edits. Client UI checks are conveniences. A personal card conveys no authority. Already delivered information cannot be recalled from a recipient.
4. The hosted writer batches page, board and schema edits, tracks in-flight writes and processes acknowledgments. The server persists accepted state and sends tailored snapshots, asset updates and movement messages. A rejected save can require downloading unsaved work. There is no automatic collaborative text merge. Layout writes stay local. Account profile and dice preferences can follow the account on the same server.

## Persistence and compatibility

- **Offline.** IndexedDB database `gummer` version 2 separates pages, documents, boards, assets, references, relations, settings and definitions. `Workspace.commit` derives references and queues writes. `flush` checks the optimistic revision and commits a transaction. A stale writer stops. Use one editing window. The raw recovery JSON includes local state and has no built-in restore command.
- **Legacy.** Opening a v1 board store preserves the old `current` record and seeds the new structure. Missing records fail validation. Fresh workspaces receive sample content. Older document-backed sheets without a document version seed sections from previous values. Back up valuable data before changing migrations.
- **Hosted.** The server keeps worlds and account records in `gummer.sqlite` and uploaded assets under the data directory. Back up the directory with the server stopped, including SQLite sidecars. Run one server per directory. Membership layouts are browser-local under `gummer.layout.` plus membership ID. Preview uses a separate namespace and suppresses saves.
- **Transfers.** Portable v1 `.gum` JSON contains a board with uploaded images inline and built-in art by key. It omits campaign documents. Board history is bounded to 50 changes in memory. `campaignSnapshot` exports a campaign subtree, documents, boards, schema, package settings and referenced assets for server import. Personal layouts and memberships do not travel with that copy.

## Development and maintenance

Use Node 24 with npm. Install with `npm ci`. Set an initial admin password interactively or via `GUMMER_ADMIN` for unattended first launch. Never put a live data directory inside the static build.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local Vite UI with a proxied Fastify backend |
| `npm test` | Node test runner with TypeScript stripping, including IndexedDB and live server tests |
| `npm run build` | Type-check and bundle into dist |
| `npm start` | Serve the built app and API |
| `npm run preview` | Preview static Vite output. Use the offline query for local storage |
| `npm run offline` | Build and inline the client, font and sample art into dist/Gummer.html |

### Local artwork for development

Close Foundry and point the importer at your own installed dnd5e folder containing `system.json`.

```sh
npm run art:local -- "/path/to/Data/systems/dnd5e"
npm run dev
```

The importer reads a temporary copy of installed packs, matches source IDs and falls back to unambiguous names by kind. It reports counts and writes `.local-art/report.json` and a manifest alongside copied art. Portrait and token images fall back to each other. Missing art uses the regular UI defaults. Keep this development server local. The directory is ignored by Git and Docker and the production client skips the manifest. Remove `.local-art` to reset.

### Visible rule structure

A package reads the names a player can see. For example, in the conceptual path `Player_Characters.Steven.Statistics.AC`, Statistics is a block and AC is its named entry. Page and block IDs preserve links and copy identity. They do not substitute for the visible definition. Treat a required heading or column rename as a change to the page type and its readers. The existing template guard checks imported rule headings and columns while the template is locked. A value edit leaves that contract intact.

The 5e package converts the same record into a read-only compendium view and ordinary editable Notebook tables. Use **Customize in campaign** to create a copy. Old campaign copies keep their current documents. They do not acquire new tables on regeneration.

- New supported 5e documents show **Grants** through a self-referencing `databaseView` with view ID `five.grants`. The slash menu can restore the view without changing its entries. Older documents retain a fallback panel.
- In legacy tables, **Abilities**, **Targeting** and **Effects** share the visible Action number. Range or Damage in a value cell refers to the same page's corresponding field. For example, copy Cone of Cold, change Damage to `5d10 fire`, Targeting → Size to 30 and Abilities → Save to dex. Prepare that copy and inspect the cast. Size uses the listed units. Separate measurements such as Width stay available even when targeting is manual.
- A cell may contain dice. Creating or copying an Instance preserves `3d6` exactly. Opening a sheet and evaluating Statistics never implicitly roll an authored attack. The player chooses when to invoke it. Unsupported damage expressions require manual resolution.
- **Progression** and **Spells** use package page references. Evaluate grants at the owning class level, with primary and secondary restrictions. Show each source, deduplicate outcomes and report cycles or unavailable targets. The first class entry supplies primary training. Training contributed by a rule stays separate from manual training.
- **Choices** show available training and expertise options. **Scaling** supplies numeric statistics by level. Starting equipment, item choices, ability improvements, persistent modifiers, charge costs, recovery and conditions remain inspectable for manual use. The package does not execute arbitrary source expressions. A prepared spell granted through a feature can be cast through the usual slot workflow. Check exceptions and free uses manually.

After an import, inspect the conversion diagnostics and run `node --experimental-strip-types --test tests/rule-tables.test.mjs`. Unavailable records must remain visible as missing references. Never bypass the source filter to satisfy a link.

### Guided advancement and spell areas

The 5e guide reads the package progression and class spell lists. It stages choices in the browser tab until confirmation. Inventory, features and spells remain memberships. Training selections are a visible source/skill table. Recompute eligibility against grants and manual training, including expertise after proficiency. Slot limits use the class track for single-class characters. Existing custom limits require opt-in. HP rolls happen only on request.

The client and host share [area geometry](src/areas.ts). One grid step represents five feet even with snapping or grid display off. Test the token center once regardless of size, including exact edges and allies. A cone has a flat end as wide as its length unless an angle is supplied. Lines use their width or one square. Directional templates start at the caster center and exclude the caster. A self cube extends forward. Point cubes and squares are centered on the selected point. Radial shapes use a planar circle and can include the caster. Picking a token uses its current coordinates. Walls, elevation, cover, exclusions and unusual templates remain GM calls.

Confirmations carry the reviewed recipients, point, turn and a per-cast identifier. The host rebuilds the action and area against visible tokens, rejects stale target sets and suppresses duplicate submissions while the original card is in the feed. The ordinary card flow handles saves and GM-approved damage.

### Updating the bundled data

Use Python 3 with PyYAML (LibYAML enabled) and the source archive of [foundryvtt/dnd5e release-6.1.2](https://github.com/foundryvtt/dnd5e/tree/release-6.1.2). From this repository run

```sh
python scripts/foundry.py /path/to/dnd5e-release-6.1.2/packs/_source
npm test
npm run offline
```

The build-time importer reads unpacked YAML, resolves journal and item references, and emits a compressed JSON snapshot. It cannot open installed LevelDB packs, live worlds, purchased modules or arbitrary systems. Record IDs retain the source pack and ID. Item and actor imports require explicit CC-BY-4.0 metadata. Only the system's public reference journals are used. No art or executable macros are bundled. See THIRD-PARTY.txt for credits.

Descriptions come from source markup with formatting flattened, secrets removed and selected references expanded. Review unresolved references, inline commands and actor actions against the source before play. Structured activities provide weapon, spell and monster rolls. Check proficiency, critical dice, cantrip scaling, saves and special effects at the table. Use manual resolution to post the description without spending a slot. Conversion diagnostics go to `data/foundry-diagnostics.json`. The snapshot contains a converted subset of the system. Regeneration replaces the bundled data only. Customized copies do not receive automatic updates.

## Architectural direction

The following are design goals. Preserve compatibility while working toward them.

- Separate permanent block identity from human-readable sheet labels. Today heading cards can follow a rename while named sheet lookups may become unbound.
- Keep package-specific calculations and rendering in package contracts. Some standard field keys and 5e UI imports still cross those boundaries.
- Keep local presentation preferences separate from shared content as the legacy layout structure evolves. Provide explicit migration paths and tests before changing data ownership.
