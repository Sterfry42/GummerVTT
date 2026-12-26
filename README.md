# Gummer VTT

A server-first tabletop with a shared Notebook and Tabletop, campaign roles and one-time invitations. See [hosting and upgrades](HOSTING.md) before starting an existing server.

See [Gummer design tenets](TENETS.md) for how pages, databases, packages and tokens work together across Notebook and Tabletop.

## Player identity and dice

Open **Roll dice → Player & dice** or **Appearance → Player & dice**. Choose a display name, avatar, player accent and dice color. Use **Roll preview** to try the dice privately. Hosted preferences follow your account across campaigns on the same server. Offline preferences stay in your browser. Character portraits and token art stay with the campaign.

**Show rolls** controls the animation and sound you receive. Use the audience menu in Chat to choose who receives a roll. Hosted rolls use the server's recorded faces. The dice tray supports advantage and disadvantage for one d20 with an optional modifier. Initiative follows the visibility of the scene and token.

Use `[[Page title]]` in chat or paste a copied page reference to link a character or other page. Click a character portrait to open the page or a combat portrait to locate its token. Players can collapse the character bar and enable the connected-player strip in preferences.

Packages can register numeric dice with `dice: [{ sides: 30, label: "Fate d30", shape: 20 }]`. Enabled packages add tray shortcuts. The existing parser supports 2 through 1000 sides. The optional visual shape uses a d4, d6, d8, d10, d12 or d20 mesh and does not change roll probabilities.

## Run

Use Node 24 and npm. Choose the admin password in the terminal on first run, or set GUMMER_ADMIN for unattended setup. Sign in as **admin**.

```sh
npm ci
npm run dev
```

- `npm test` runs the board model tests.
- `npm run build` type-checks and builds the static app in dist.
- `npm run offline` also bundles the sample art, font and app into dist/Gummer.html. Open the file directly in a modern browser.

## Campaigns and appearance

Use the house button to return to Campaigns. Server campaigns live in SQLite. The optional offline collection uses browser storage and does not enforce multiplayer permissions.

The gear on a campaign changes its name and built-in packages. Standard supplies the Notebook. Disabling Tabletop keeps scenes and hides the board tools. Choose Studio, Dark, Midnight blue, Light or Christmas on the home screen or from the sidebar. Appearance applies to this browser across campaigns.

## Quick open and commands

| Shortcut inside a campaign | Action |
| --- | --- |
| Ctrl/Cmd+P | Search pages in Notebook or entities, tokens and scenes in Tabletop. |
| Ctrl/Cmd+Shift+P or F1 | Search commands, including every saved page type. |
| Ctrl/Cmd+K | Keep using workspace search with individual block matches and scene search. |

If the browser reserves a shortcut, use the magnifier beside the dice. Typing `>` in Quick Open switches to commands. Use arrows and Enter to choose, or Escape to close. Try `item`, `3d20` or `Roll 2d6 + 3`. Choose an expression to roll immediately or select **Roll dice** to compose a roll. Click the same die again to add another. Hold Shift when choosing a roll to edit it. Chat accepts `/r 2d6 + 3` and `/roll d20` and keeps the results for the chosen audience. Entity results open sheets when a scene is active. Without a scene they open the source page.

## Workspace panels and contextual actions

Open **Panels** in either view. Panels in the same dock share a tab strip. Choose Left, Right, Bottom or Float, drag an edge to resize, and drag a floating title to move it. The minus button collapses the group into a strip. Right-click a title to lock its placement. Pin a sheet or a scene tool to keep it available when switching scenes. Layouts are local to this browser.

**Chat** follows the campaign. Right-click a message to copy it or reuse a dice expression. **Combat** lives in Tabletop. Choose visible participants, start from the selected token, or use a token’s context menu. Enter initiative directly or roll the remaining scores before starting the first round. Players can roll for eligible tokens and end their own turn.

Select a token for quick actions, then right-click or use the ellipsis for more. Press R to toggle a local target. A white ring indicates selection, pink dashes mark targets, a mint arc marks your character, and gold shows the active turn. Type a value into HP to set it directly, or use a signed value like +3 or -5 to adjust it. A drag previews the destination and distance to authorized viewers. Release to move or press Escape to cancel.

Right-click a page or a block’s drag handle to copy a reference. Paste it into Quick Open to navigate or into an editable document to insert a link. Alt+/ opens block actions while editing. Drag pages into a document to link them. Use Alt+Left and Alt+Right for workspace history and Ctrl/Cmd+B to toggle the sidebar outside text fields. Shift+right-click keeps the browser menu.

## Starter pages

Choose Standard or Blank when creating a campaign. To append the standard outline to an existing campaign, use **Page settings → Add campaign outline** on its root page. The outline creates Summary and three nested databases with editable blocks. Removing an embed preserves the underlying database. Deleting the database page itself also deletes its children.

**Player Characters**, **Campaign Pages** and **Sessions** default to Player Character, Page and Session respectively. New lets you override the type. Database Settings changes the default across views. No type filters are added. A character outside the gallery remains searchable in the Entity Browser. A new scene contains Board and Notes. Use the slash menu to add the same blocks yourself.

Document-backed sheets warn before a structural change removes a binding. Confirming unlocks that page across reloads. Page settings can restore warnings. Edits to values, images and prose work normally. Location, Faction and Rule templates open as reference sheets in Tabletop.

## Around the table

Click the scene name to filter scenes by name or folder, import a .gum file, load a sample or create a scene. Pin the navigator to keep the full tree visible. In Notebook, the pin beside page actions adds a page or heading to the workspace. Pins show text and table previews. Open the title to edit in Notebook. New heading pins follow block IDs when available. Older pins use heading text.

The scene gear also handles renaming, notes and exporting the current scene.

Use the gear beside the scene name to load a PNG, JPEG or WebP map. Grid settings control square size, offsets, opacity and snap. Changing the grid keeps token centers in world coordinates. Open **Panels → Entity Browser** to place a character or drag a portrait file onto the board for an instant marker. Select a marker to edit it or create or assign a character. The crosshair finds it on the map.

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

### Acting at the table

Players act as their active character. As GM, select one token or use the current GM combatant. Right-clicking a target keeps your actor. Use **Act as** to start from a different token or select several tokens for group commands. Instances can share a source page while keeping separate HP.

- Right-click a target and choose **Attack**, **Cast spell** or **Use item**. You can also start on the actor, on a sheet or in the command palette. Pick a token on the map or from the target list. For multiple targets, select each and choose **Continue**. For circular areas, choose a center. Escape cancels.
- Search by name or category. Use arrows and Enter to choose, the star for favorites and the circle for a default melee attack. Recent choices and favorites stay in this browser per player and character. Hold Shift or check **Configure before use** to review modifiers. Select an available spell slot to upcast.
- In running combat, drag a participant over an opposing participant to preview a melee attack. Release to review before executing. The attacker stays put. Shift-drag forces movement. PCs default to party and creature instances to hostile. The GM can override this with **Set allegiance**.
- Choose the audience in Chat before acting. The hosted server checks control and visibility, reconstructs the action from enabled packages and rolls the dice. The GM can approve full or half damage or healing once per recipient. Resolve saves and situational effects before applying. **Roll again** is a new action and can spend another slot.

### Placing creatures

GMs can drag from the library, choose **Place on Board** on a placeable page or sheet, right-click empty space, or use Shift+Enter on a placeable search result. Click to place, hold Shift or enable **Repeat** for additional tokens, and press Escape when done. **Place at center** works without pointing at the board. Repeated placements reuse the matching campaign entry.

Offline mode uses IndexedDB to autosave multiple scene pages per browser origin. Export a .gum file to take an individual board to another device. Local file storage differs by browser. The board menu imports saves. Version 1 stores JSON with uploaded images inline and built-in art by key. The last 50 board changes can be undone until reload.

## Structure

- src/actions.ts discovers actions from enabled package providers. A provider receives the actor, optional token, board, active event and a page reader. Return stable local action IDs, targeting and availability metadata, and a plan that returns roll steps and an optional resource update. Only requests with package-qualified IDs and configuration cross the wire. Both client and server load the same rules. See src/packages/fiveActions.ts and src/standardActions.ts.
- src/model.ts owns versioned data, identity, placement and import validation. Positions are token centers in world pixels. The model can run without a DOM.
- src/view.ts renders the active Board in a Phaser scene. Camera, selection, active gestures and the decoded image cache are local to the view.



## Assets

Sample environment and portraits generated for Gummer. UI uses Lucide and Manrope. See THIRD-PARTY.txt for dependency notices.

## Phase 2 workspace

Open the sample scene in Document to edit notes and move tokens inline. Open scene takes that board to Tabletop with all controls. Use the sidebar plus to create a session, note or scene. Create campaigns from Home. The ellipsis menu moves, duplicates or deletes a subtree. Ctrl/Cmd+K searches titles. The workspace stores tabs, view choice and appearance locally.

Type / at the start of a line for blocks or @ to insert a page link. Select text for formatting. Drag the grip beside a top-level block to reorder. Use /board to embed the scene board or create a new child scene from a note, or /embed to reference an existing board. Ctrl/Cmd-click opens web links.

**Persistence.** Use one editing window per origin. The first launch upgrades the old IndexedDB store without removing the v1 current record. The new database stores pages, structured Tiptap documents, board records, derived links, assets and local layout separately. Failed reads never initialize the sample. A stale writer stops instead of overwriting a newer workspace. Save options provide a raw recovery JSON download for manual recovery. The app has no recovery JSON importer yet.

**Scope.** The .gum export in Tabletop contains that board and its images only. It does not include notes or linked pages.

- src/main.ts owns the workspace shell and navigation.
- src/editor.ts mounts the editor, custom blocks, links and board views.
- src/tabletop.ts owns board tools, scoped shortcuts, view disposal, undo and redo.
- src/storage.ts migrates records and commits workspace edits using an optimistic revision check.

## Phase 2C and 2D — Campaign Cards

Fresh sample workspaces include Campaign Cards. Older workspaces keep their pages. Use **New page → Database** for a new collection. Switch to Document to write alongside it.

- **Views.** New databases include direct children and pages you explicitly link with New → Save existing page links. Older databases keep nested descendants. Settings can change nested membership or target all workspace pages or descendants of another page, such as a campaign. Add named views with +. Each has its own layout, source, filters, sort and columns. Filters match together. Removing a view preserves its pages. Deleting a database page deletes its nested pages as usual.
- **Editing.** Open a row by name, or click a value to edit it in place via the property dialog. On galleries, use Add cover on the page to set a portrait. A page image or the scene background is the fallback.
- **Properties.** Add a workspace property or reuse one by name. Text, number, date, checkbox, select, multi-select and relations are supported. A property definition is shared, so renaming it affects every view. Relation fields can track a positive quantity per target page. Each character owns their counts independently.
- **Navigation.** Ctrl/Cmd+K searches titles, page text and property values. Narrow results to a campaign. Use @ or [[ to choose a page. Typing a complete double-bracket link can create a missing page. Backlinks include mentions, database and board embeds, token references and relations. Click a text hit to jump to the source paragraph.
- **Types.** Page settings → Save as page type creates a workspace template from the current document and its property keys. New pages get fresh block IDs, empty properties and references to the same embedded resources. Retyping an existing note preserves its content.
- **Inline views.** Type /database to create and embed a collection. Use /link followed by a database or view name to insert a saved view of an existing collection. /table remains a plain text table.

Server campaigns persist their schema and templates alongside pages. Backlinks and search derive from visible records.


## Phase 2E · Notebook and Tabletop

Switch workspaces from the top bar at any time. Notebook keeps the page tree, tabs and database views. Tabletop remembers the last scene. Expand its sidebar to browse scenes grouped by their parent pages. Ctrl/Cmd+K starts with scenes in Tabletop and can expand to the whole workspace. **Open scene** in Notebook jumps to that specific scene. Camera, selected token, tool and document scroll are remembered during the session.

Select a token for contextual actions. Open Panels → Scene Contents for the roster. The Inspector follows selection. Choose a dock and pin a panel to keep it open across scenes. Panels also controls always-visible token labels. The dice button works in either workspace. Tap a die for an immediate roll or enter a formula such as 2d6+3. Click a previous formula to reroll. The latest 20 rolls stay in memory until reload.

The glasses summon or dismiss McGummer locally. Pet him with a click, drag to move, double-click to nap or right-click for help, activity settings and movement. Click to interrupt his smithing. Visibility and activity preferences stay on this device. You can choose a local audio file in McGummer settings for the anvil. Use a single short tap under 0.8 seconds. It lasts for this session only. Reduced motion follows the system preference.

## Phase 2F · Characters and items

In Tabletop, open **Panels → Entity Browser**. Search entities in the current campaign or open **Scene Contents** for the current tokens. Click a row for a movable sheet. Use + to place a character at the center, drag onto the map for precise placement, or use the row menu to place a group. Double-click a linked token to open its sheet. Use Placement for its size and ring on this board.

- **Player Characters** and **NPCs** share their page’s health and inventory across placements. Each linked placement uses the current Token image, then Portrait, then initials. The page cover is independent.
- **Generic NPCs** start each encounter placement with independent values copied from the definition. Try placing five wolves, damaging one, then promoting it to a named NPC. Its inventory and health follow it. Board undo can remove the link without deleting the new page.
- **Items** can be dragged onto an open character sheet or chosen in Inventory. Repeated additions increase quantity.
- **Player Notes** is a child database created for each player character. Open it from the sheet or Notebook and use Add page to write a note. The database organizes notes in the local workspace. Anyone using this workspace can read them. Player accounts, ownership enforcement and private sharing are future work.

Existing notes keep their type until you change it in Page settings or choose **Convert note** on a linked token. For an unlinked token use **Create character**. The offline app saves in the current browser. A board export alone does not contain the entire campaign or its character pages.

### Package authors

The standard package declares the sheets in src/packages/sheets.ts. A registered package can supply its own type with a sheet or replace a type's entire sheet via the presentations map keyed by type ID. Keep stable field IDs to reuse stored data. A sheet can specify the ordered fields, initial values, health pair, inventory, placement and notes behavior. Its optional render(host, page, save) callback replaces the body and can provide a presentation editor. Call save after edits. Workspace page templates get a basic form for their structured fields. The application includes no visual layout editor.


## Phase 2G · Document-backed sheets

Open a player character in Notebook. Edit the value beside Current Health in State. Switch to Tabletop and open the sheet to see the same value. Change it again from the token controls, then return to Notebook. Try renaming State to Vitals and back. Missing fields are allowed. The standard package looks for the visible text, ignoring case and outer whitespace. A designated table stays canonical within the matched section. An unbound heading uses its first direct table. Removing a designated table leaves the lookup empty.

A heading includes everything until the next heading at the same level or higher. The package helper in src/sections.ts returns whole sections, individual rows and nested sections. For example, query(doc, "character.attributes.dex", definition(page).sheet) reads the standard Dexterity row. Save as page type captures the current two-column table labels for a new type. Changes to the source document do not rewrite the saved type.

Use the Portrait and Token blocks to change artwork. Inventory is a specialized embedded database of item references, quantities and equipped flags. Player Notes embeds the character’s own child database. Notes have no access controls in local play. Existing standard sheets migrate on first open. Back up valuable browser data before trying development builds.

T opens the Entity Browser. Drag an image to the board to place a standalone marker without a dialog. Choose Create character or Assign on a selected marker, or leave it standalone. For a plain marker open Panels → Scene Contents → New marker.

## 5e Revised preview

Expand **5e Revised** under Libraries. Open a record, then choose **Actions** in Notebook or use the card in Tabletop. Choose **Customize in campaign** to make an editable standalone page. Package records load on demand in a separate in-memory workspace. Campaign settings can hide the browser and new 5e types without deleting existing pages. Pins are workspace previews with open, reorder, resize and collapse controls.

Use **Build 5e character** in the command palette to start a 5e page. Browse Libraries as read-only databases in Notebook or searchable lists in Tabletop. Drag a monster onto the board to create a campaign copy. Drop spells and items on the floating 5e player character panel. Choose **Open character sheet** from Notebook or a Tabletop entity window. Advance updates single-class features from Foundry ItemGrant records. Enter final scores, then tick the skills and saves that use proficiency. Configure maximum slots under Spells. Damage uses temporary HP first. Check HP, AC, equipment, resources and spell slots manually. The builder uses the fixed hit-die average for starting levels above one. Subsequent advancement preserves edited HP. Spell learning records names without enforcing class restrictions. Readied attacks, optional feature selection, multiclassing and effect automation are outside this preview.

### Local artwork for development

Close Foundry and point the importer at your own installed dnd5e folder containing `system.json`.

```sh
npm run art:local -- "/path/to/Data/systems/dnd5e"
npm run dev
```

The importer reads a temporary copy of installed packs, matches source IDs and falls back to unambiguous names by kind. It reports counts and writes `.local-art/report.json` and a manifest alongside copied art. Portrait and token images fall back to each other. Missing art uses the regular UI defaults. Keep this development server local. The directory is ignored by Git and Docker and the production client skips the manifest. Remove `.local-art` to reset.

### Updating the bundled data

Use Python 3 with PyYAML (LibYAML enabled) and the source archive of [foundryvtt/dnd5e release-6.1.2](https://github.com/foundryvtt/dnd5e/tree/release-6.1.2). From this repository run

```sh
python scripts/foundry.py /path/to/dnd5e-release-6.1.2/packs/_source
npm test
npm run offline
```

The build-time importer reads unpacked YAML, resolves journal and item references, and emits a compressed JSON snapshot. It cannot open installed LevelDB packs, live worlds, purchased modules or arbitrary systems. Record IDs retain the source pack and ID. Item and actor imports require explicit CC-BY-4.0 metadata. Only the system's public reference journals are used. No art or executable macros are bundled. See THIRD-PARTY.txt for credits.

Descriptions come from source markup with formatting flattened, secrets removed and selected references expanded. Review unresolved references, inline commands and actor actions against the source before play. Structured activities provide weapon, spell and monster rolls. Check proficiency, critical dice, cantrip scaling, saves and special effects at the table. Use manual resolution to post the description without spending a slot. Conversion diagnostics go to `data/foundry-diagnostics.json`. The snapshot is a subset of the system, not a verbatim edition of the SRD. Regeneration replaces the bundled data only. Customized copies do not receive automatic updates.
