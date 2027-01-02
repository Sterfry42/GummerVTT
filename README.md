# Gummer VTT

A VTT for those who miss playing DnD with a pen, paper, and a stack of notecards.

Imagine holding up a stack of cards and saying, “This is my character.” One describes your class, another your background. The rest might be spells, equipment or something you invented at the table. You can rearrange them, pass one to another player or write a new one. That freedom is the goal. Gummer works across rulesets.

Gummer is a campaign notebook and virtual tabletop for tabletop roleplaying games. Write down a rumor between sessions, link it to the place it came from, and keep it beside the map when the party starts asking questions.

See [Design](DESIGN.md) for how pages, databases, packages and tokens work together across Notebook and Tabletop.

## Everything begins with a page

A campaign, scene, location, character, item or spell shares a foundation with an ordinary note. Start with prose. Add a checklist or table, give the page a type, save a useful structure as a template, or gather related pages into a database. A page can appear in several views while keeping one identity.

## One world, two ways to experience it

**Notebook** is for writing, following links and organizing a campaign. **Tabletop** puts its scenes, tokens and character sheets within reach during play. Change a linked character’s health on the table and the new value is there in the notebook. Keep a page or section handy in either workspace with **Notecards**.

## Make the game your own

Choose packages in campaign settings. Standard supplies notebook tools and basic sheets. Tabletop adds boards. The optional 5e Revised library supplies rules and reusable content. Browse an entry as a reference or choose **Customize in campaign** to edit an independent copy. Gummer aims to support different systems through packages. You can already make page types in the workspace. Adding executable rules requires development work.

## Collections and characters

In Notebook, use **/Database** to organize pages. **New** creates a child and **Move here** changes an existing page’s home. Use **/Collection** to bring pages together from anywhere. **Add existing** searches available pages and libraries. Type a title to create a page from the picker.

Use **Add column** to choose shared page information, a local value for each entry or a calculated statistic. **/Database view** embeds a saved view. Removing the block leaves the source intact.

Choose **↗ Link** to follow a shared definition or **ⓘ Instance** to own an editable snapshot. Click **Default** in the add picker to change the first choice for that Collection. The other choice remains available. Open an instance from its row or pin it to Notecards. The original can change or disappear without changing your copy. Links inside it still follow their own sources.

Right-click a row for **Convert to instance**, **Duplicate entry**, **Copy entry**, **Move to collection** or **Promote to page**. Paste from the destination’s add picker. Promotion makes the instance a registered page and leaves a link in its row. Give a wand to another character to carry its charges with it and reset Equipped. A stack represented by one instance moves together.

Open **Scene Objects** on a scene in Notebook to inspect placements, edit X and Y in world pixels or hide a token. On Tabletop, placement defaults to links for PCs and instances for reusable creatures. Override the choice while placing. Use **Copy token** and **Paste token** to copy a customized creature. Promoting it keeps its position, visibility and encounter identity. Standalone markers still work.

Use **/Table** for freeform writing or **/Statistics** for named numbers. In **Statistics settings**, add sources and choose which entries count. Click a total for the breakdown. See [User journeys](JOURNEYS.md) for examples of how GMs and players prepare and run a game.

With 5e Revised enabled, run **Build 5e character** in the command palette. Alternatively, create a **5e · Player Character** page and link classes, equipment, spells and features in **All components**. Set levels in **Classes**, check **Equipped** in **Inventory** and check **Prepared** in **Spellbook**. The **Database** tab opens the full collection. Click AC or Level above the document to inspect the calculation.

Players can also choose **Build 5e character** while joining. Expand steps in any order, inspect rules, and use **Review** to find outstanding decisions. The Spellbook filters by class and level. **Show all levels and classes** allows exceptions. **Save draft & close** keeps an unfinished build in this browser tab. Use **Discard** to abandon the draft. A saved character lives in Notebook.

On **Advance**, use **Level up** for the primary class. Check the hit point preview, any new skill choices and the slot limits. Applying class limits preserves spent slots. Review previous levels, multiclass resources, special grants and existing spell preparations manually.

Open the character sheet from Notebook or a linked token. Use **Advance** to change selections, **Skills** for training, **Gear** for equipment and **Spells** for slots. Use **Actions** for rolls and targeting. Clear the State table’s AC cell to use automatic armor and Dexterity. A filled AC cell sets the base before a shield. The Level cell is a fallback when no class resolves.

## Vampire: The Masquerade V5

Enable **Vampire: The Masquerade · V5** in campaign settings. Search for **Build V5 vampire character** with Ctrl+Shift+P. Joining players can select **V5 · Vampire** and choose **Build V5 vampire**. The builder checks the starting Attribute, Skill and Discipline distributions for full-blooded vampires, including Caitiff. Use **Suggest ratings** to fit a distribution to your priorities. Review the result and undo it if needed. **Save draft & close** keeps the build in this tab. **Discard** clears it.

On **Play**, choose an Attribute and an optional second trait. Set the difficulty and adjust the modifier for specialties or circumstances. Red d10s are Hunger dice. Chat shows the result and the dice, using your current visibility setting. A failed **Rouse check** raises Hunger. The sheet shares the character’s Notebook data. Find short rules summaries with Ctrl+P or **V5 rules** on the sheet.

Powers, predator effects, Advantages, Flaws and specialties are notes. Apply their changes manually after creation. Health and Willpower show base capacities. Handle damage conversion, Willpower rerolls, forced checks at Hunger 5, frenzy, XP spending and Thin-blood creation at the table.

The [Foundry WoD5e system](https://github.com/WoD5E-Developers/wod5e) served as a behavior reference for the character fields and Hunger mechanics. This native package runs independently and includes no Foundry assets or importer.

## Getting started

Joining someone’s game? Open your private invitation, sign in or create an account, and choose a character if prompted. You only need a modern browser.

To explore on your own, run Gummer locally and open `/?offline=1` on that site. A fresh local collection includes **The Emberwilds**. Open **Emberfall Crossing**, read the notes and choose **Open scene**. Try double-clicking a linked token to see its sheet.

## Running locally

Install Node.js 24 and npm. In the repository run

```sh
npm ci
npm run dev
```

Set the initial **admin** password in the terminal, then open the printed Vite address. Keep the development server on loopback. For a production build run `npm run build`, then `npm start` and visit [the local server](http://127.0.0.1:3000). For a standalone browser file run `npm run offline` and open `dist/Gummer.html`.

## Hosting and joining a game

1. As admin, open **Server administration** and create or import a campaign. Its creator joins as GM.
2. Select your name and role, then **People & invites**. Choose the role and send each person a different one-time link privately.
3. Players can claim an available character or create one. As GM, present a scene from the session menu. Share its notes separately if players should read them.
4. Return through the home page to reopen a joined campaign. Sign out on shared devices.

Read [Hosting and upgrades](HOSTING.md) before exposing the game to the internet or upgrading a server. A loopback URL only works on the host.

## Essential workspace interactions

Players act as their active character. Click your portrait to open the sheet. As GM, right-click a token and choose **Act as**, then select a recipient. Use the command palette or right-click the recipient to choose an action. The small arrow marks your actor. A gold outline marks the current turn. During combat the GM automatically acts as the current GM-controlled combatant. **Stop acting as** releases a manual override.

For a cone or line, aim from the caster token toward a point or another token. Move the pointer or use arrow keys (Shift for smaller steps). Check the highlighted tokens, then click the board or press Enter to review. **Move area** lets you aim again. The final cast spends the slot. Escape during aiming cancels without spending it.

Use **Change target** while reviewing an action. Escape cancels a targeting step and restores the prior selection. Right-click a token, page, row or panel for commands. Use **More…** to search the remaining commands.


- Type `/` for blocks, `@` for a page link or `[[` to find a page. Drag a block by its grip. Right-click a page or block grip to copy a reference.
- Click the dice icon for the tray. Right-click it or press Shift+F10 while focused to preview and save dice colors, finishes and sounds. Chat controls the roll audience.
- Use the left activity bar to open tools in either mode. Right-click the bar background to move it to the other side. Drag a tab to reorder, drop on a workspace edge to dock, or drop over the board or document to float. Drop near the top or bottom of a side panel to split it. The bottom dock splits left and right. Drag dividers to resize. Right-click a tab for placement options, double-click to maximize and press Escape to restore. Workspace settings includes **Reset workspace layout**.
- Choose **Add to Notecards** beside the page actions for a page or heading. You can also drag a page or the **Add to Notecards** handle on a floating sheet into **Notecards**. Use **+ Add** to search, drag cards to reorder, and use **⋯** to choose fields, resize, move, duplicate or remove a card. Closing the panel keeps your collection.
- In Tabletop, click the scene name to find or create a scene. Use its gear to choose a map and adjust the grid. Drag a placeable entity from **Entity Browser** onto the board. Select a token for quick actions or right-click for more.
- Choose an audience in **Chat**, then try `/r 2d6 + 3`. **Player & dice** controls your appearance and dice effects. **Show rolls** changes the animation you see, independently of who receives the result.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl/Cmd+P | Quick Open for pages, entities, scenes or dice |
| Ctrl/Cmd+Shift+P or F1 | Find commands, including **Open Notecards** |
| Ctrl/Cmd+K | Search the workspace, including text matches |
| Alt+Left / Right | Navigate workspace history |
| Ctrl/Cmd+B | Toggle Navigation outside text fields |
| Alt+/ | Open block actions in the editor |
| V / H / M | Select, pan or measure on the board |
| T | Open Entity Browser |
| Ctrl / ⌘ + click | Act as a token (GM) |
| [ / ] and G | Cycle tokens and frame the selection |
| Escape | Dismiss or cancel |

Use the magnifier if the browser reserves a shortcut. In Quick Open, type `>` for commands and use arrows and Enter to choose.

## Storage and portability

Hosted games use SQLite and an asset directory. Back up the entire server data directory while stopped. Offline campaigns autosave in this browser on this origin. Use one editing window at a time. Local file storage varies by browser. **Export for server** and **Import campaign** transfer a private, independent campaign copy. A **.gum** file transfers only a board and its images. Personal layouts and Notecards stay in the browser.

## Current limits

Offline play has no multiplayer access controls. Notecards reference pages, sections and library definitions. Check an individual creature token for encounter health. The 5e tools total individual class levels. Set multiclass HP, choices and spell slots manually. Check resources, saves, critical hits and situational effects at the table. A raw recovery JSON download has no in-app importer.

## Project guide and credits

Read [Design](DESIGN.md) for product principles, [UI](UI.md) for interaction standards and the component showcase, and [Architecture](ARCHITECTURE.md) for internals, tests, packages and artwork instructions.

Sample environments and portraits were generated for Gummer. The interface uses Lucide and Manrope. The bundled rules include material from Wizards of the Coast LLC’s [SRD 5.2](https://www.dndbeyond.com/srd) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [third-party notices and attribution](THIRD-PARTY.txt) for details.
