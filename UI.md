# Gummer UI

[Design](DESIGN.md) explains the product principles. This guide describes how core features and packages should behave. Use it when adding a command, editor or presentation.

## Infer the obvious. Make overriding trivial.

A GM acts as McGummer, selects Bandit 2 and chooses **Attack → Warhammer**. The action shows **McGummer → Bandit 2**. The GM can change the recipient before committing. Gummer already knows both participants, so it skips the target picker.

- **Prefer verbs.** Use “Act as”, “Give to…” and “Open sheet”. Say what will happen and name the subject when it might be ambiguous.
- **Ask only for missing information.** Skip a one-choice picker. A page with no sections goes straight into Notecards. Preserve meaningful choices about shared data, cost and irreversible changes.
- **Respect specific intent.** Attack lists attacks. Cast spell lists spells. Actions shows the full catalog.
- **Offer several paths to one operation.** Reuse permissions, validation, configuration, execution, undo and reporting. Give each control a reason to occupy space.
- **Keep temporary controls temporary.** Change the current controls as the task changes. Leave the user's pinned references and layout alone.

## Workspace and panels

Modes change the primary view. Panels belong to the workspace. Keep the header and activity bar available across Notebook and Tabletop. Center search on the window when space permits. The logo goes home and its context menu changes the mark.

The activity bar opens tools wherever they live. Docks own dimensions and tab order. Panels own content. Keep encounter and scene context independent of the open document. A mode change preserves placement, visibility and active tabs. Pinning a reference to Notecards remains a separate action.

Every panel must be movable, closable and recoverable. Provide menu equivalents to dragging, preview destinations before dropping, and let Escape cancel. Preserve a usable center area and offer layout reset from settings and commands.

## One character, one sheet

**Open sheet** goes directly to the preferred full sheet for that character. Double-click a token, press Enter with it selected, or use Open sheet in its menu. A player can open their own sheet in one click from their existing character identity, even when their token is off the board. Reuse an open sheet and focus it.

Resolve the exact instance before opening. Two bandits from one source can have different HP. Use the package sheet when it supports the subject, otherwise use the standard sheet. Respect read permissions and offer a read-only view where appropriate.

The Notebook page is the writing surface. A Notecard is an optional reference to a page or section, useful for keeping a stat or spell handy. Neither is an intermediate step to the sheet. Remove the automatic mini-sheet and the separate acting-character bar. Keep **Open in Notebook** and **Inspect** distinct from **Open sheet**.

## Acting, selecting and targeting

| Question | Source | Visual cue |
| --- | --- | --- |
| Who acts? | Player's active character or GM's acting token | Small downward arrow above the token, local to the user |
| What am I inspecting or editing? | Current selection | Crisp outline |
| Where did I invoke this command? | Direct subject, such as a right-clicked token | Menu anchored to the object |
| Who receives this action? | Recipients of the current action | Names in the action and temporary marks while choosing |
| Whose turn is it? | Encounter tracker | Gold outline |

Players act as their active character automatically. A GM starts without an actor outside combat. **Act as** is available in the token menu and command palette. Ctrl-click is an optional shortcut where supported. **Stop acting as** releases the manual choice and resumes automatic behavior.

At the start of a GM-controlled NPC turn, act as that token. On a player turn, clear the automatic actor. A GM can override for a reaction until the next turn. Clear combat assumptions when combat ends. Release invalid actors on removal, loss of control or scene change. Selecting, locating or inspecting another token never changes the actor.

### Resolve recipients once per action

1. Self actions use the actor. Actions without recipients ignore selection.
2. Honor an explicit recipient first. For a directed action on a right-clicked token, use that token ahead of the background selection. Opening an actor's own menu does not imply self-attack.
3. For a single recipient, infer a single eligible selection. Show the actor and recipient before execution. Offer **Change target** when reviewing. Never silently substitute someone else for an invalid choice.
4. For multiple recipients, seed the action from relevant selections, show who is included and allow changes before **Continue**. For an area, preview the affected tokens as the user places the center.
5. Ask for missing or ambiguous choices on the board or through an accessible list. Replace the selection controls in place. Restore selection and focus on completion or cancellation. Discard temporary targets in both cases.

Selection may persist across actions. Re-evaluate it each time. There is no separate lock-on list, Target/Untarget toggle, clear-targets control or second targeting bar. A lasting mark imposed by a game rule belongs to the ruleset.

Check eligibility again at execution. If the target moved or became unavailable, preserve the action and let the user repair the choice. Follow the ruleset's distinction between warnings and hard limits. Never disclose hidden objects through suggestions or explanations.

## How people find operations

| Path | Purpose |
| --- | --- |
| Visible control | Make the common task obvious |
| Right-click, ellipsis or keyboard menu | Discover what can be done here |
| Drag and drop | Express source and destination directly, with a preview and a non-drag alternative |
| Quick Open · Ctrl+P | Find an object |
| Command palette · Ctrl+Shift+P | Accelerate any operation using the current context |
| Shortcut | Repeat a frequent operation |

Use a stable command ID plus the bound actor, subject and recipients to remove duplicates. Keep distinct subjects visible. Do not infer behavior from translated labels.

**Menus.** Allow seven actionable rows per level, counting submenu triggers and **More…**. Allow one level of submenus. Use a dedicated searchable picker for longer lists. Support pointer, touch and keyboard. Preserve native text editing menus. Prefer commands meaningful at the clicked location.

**Palette.** With no query, prioritize actor plus selection, selection, actor, current page or scene, then workspace. Show a portrait or context label and accessible names. With a query, prioritize search relevance. Omit irrelevant or out-of-range suggestions. An explicit search can explain a known limitation and offer a permitted override. Hide unauthorized commands entirely.

## Shared components

| Component | Use it for | Why |
| --- | --- | --- |
| Identity | Portrait, name and optional context | Recognize the same object in chat, menus, sheets and initiative |
| Selection bar | Frequent operations on the selection, temporarily replaced by action controls | Keep one task in focus |
| Inspector | Editable properties of the selection | Separate configuration from the list of actions |
| Preview | Brief, read-only information on hover or focus | Check a fact without leaving the board |
| Notecard | A reference deliberately kept nearby | Let users decide what stays visible |
| Inline editor | One value, such as HP | Keep the value and change together |
| Menu | A short set of verbs | Make relevant operations easy to discover |
| Picker | Search, filter and choose from many objects or actions | Avoid deep menus |
| Popup | A focused decision or short form | Provide consistent validation, cancellation and recovery |
| Panel | Ongoing work alongside the current task | Preserve layout and drafts across interactions |
| Page | Persistent content | Maintain a single source for shared information |

### Popup behavior

Use Gummer's themed Popup for application prompts, confirmations and forms. Do not call browser alert, confirm or prompt. A styled HTML dialog can supply accessible modal behavior internally. Use an anchored popup when the rest of the workspace should stay interactive.

- Give the popup an accessible title, sensible initial focus and explicit actions such as **Heal**, **Apply damage** or **Delete page**. Explain irreversible consequences before committing.
- Keep validation near the input. Preserve entered values on failure. Prefer scoped undo for recoverable changes.
- Escape closes only the innermost interaction. Restore focus to the invoker. Trap focus only while modal. Never close unrelated dialogs to enter board targeting. Suspend the initiating popup and restore its draft on return.
- Use shared theme colors, spacing, typography, icons and focus styles. Test narrow docks, keyboard-only use, touch and reduced motion. Pair color and motion with another cue.

## Implementation guide

Use the existing DOM and TypeScript components. Add a new primitive when another real workflow needs the same behavior. Keep package mechanics out of presentation helpers.

### Theme and layout

`src/ui.css` maps the workspace and Studio theme variables to semantic roles on the body. Use `--ui-bg`, `--ui-raised` and `--ui-inset` for surfaces, `--ui-text` and `--ui-secondary` for text, and `--ui-divider` for boundaries. Use `--ui-accent`, `--ui-selection` and `--ui-focus` for interaction states. Pair `--success`, `--warning` and `--danger` with text or icons.

Use Manrope via `--ui-font`, `--ui-small`, Lucide icons, the four `--space-1` through `--space-4` steps, `--control`, `--radius`, `--panel-radius` and `--shadow`. Use the browser top layer for modal dialogs and menus. The menu fallback layer is `--menu-layer`. Use `--quick` and `--ease` for brief transitions. Check coarse pointers and reduced motion. Allow content to shrink and wrap inside panels independently of viewport width.

### Components in use

- Use `face` from `identity.ts` with a visible page, token or player. Supply an action and accessible title for interactive portraits. Keep adjacent text for recognition without artwork.
- Use `actionButton`, `contextMenu` and `pickAction` from `commands.ts`. Pass the same resolved actions to right-click and overflow controls. A picker takes a title and action array. It searches labels, aliases, context and keywords. Attach a shortcut through the same action and `shortcut`.
- Use `propertyField` and `searchField` from `controls.ts` for immediate edits and filtering. Use `healthEditor` for signed adjustments and absolute HP. The caller owns validation, clamping, permissions and persistence.
- Use `popup` from `popup.ts` with a title, submit verb, optional message, content element, initial focus and onSubmit callback. Throw a useful error from onSubmit to keep the form open. Await `ask`, `inform` or `confirmAction` for brief interactions. Native dialog cancellation restores focus. Board workflows suspend the initiating modal chain through `boardWorkflow.ts`.
- Register long-lived tools through `boardPanels` in `panels.ts`. Use `references.ts` for links and previews and `notecardUI.ts` for deliberate pinned references. Use `rowMenu` in `entryUI.ts` to share collection operations. Giving a stack requires two writable compatible collections. Independent tokens never transfer the source page's inventory through a contextual command.

### Register an operation

A package's `commands(w, context)` returns application actions. The workspace provides page access and enabled rules. Context includes user, referee and preview status, campaign and enabled package IDs. Depending on the invocation it also includes the page, scene, panel, event, selected tokens, direct token, actor page, acting token and proposed recipients. A package should use only the supplied projection. Use stable namespaced IDs and include any bound identity that changes the effect, including recipient IDs. Do not use a display label as a key.

```ts
commands(w, {kind, page}) {
  if (kind !== "page" || !page) return []
  return [{
    id: "journal.copy." + page.id,
    label: "Copy page link",
    keywords: ["reference", "share"],
    page,
    contextLabel: page.title,
    rank: 3,
    permitted: () => w.list.includes(page),
    run: () => copyText(reference(page)),
  }]
}
```

Import `copyText` and `reference` from `commands.ts`. The resolver rechecks package enablement and ancestor permissions for child actions. Omit irrelevant commands with `visible` and unauthorized ones with `permitted`. Use `disabled` for an explanation that blocks execution and `warning` for a searchable exception the ruleset allows. Supply `children` for a short submenu and a direct `run` for other entry points. Palette ranks 0 through 4 represent actor plus recipient, selection, actor, current surface and general commands. Search relevance precedes context. Higher priority promotes favorites and recent commands within a rank. Equivalent IDs bound to the same page and token collapse.

For a mechanical operation register a gameplay provider through the package action system. Supply a stable local ID, target mode, intent (`attack`, `cast`, `use` or `ability`), restrictions and plan. See `standardActions.ts` and `packages/fiveActions.ts`. Keep resource changes in the plan. A palette result or menu item calls the shared workflow in `actionUI.ts`. Hosted execution rebuilds the action and validates the request on the server.

### Development showcase

Run `npm run dev` and open `/?showcase=1` on the development origin. The development-only module uses in-memory sample tokens and skips campaign loading. Switch themes and widths, navigate the nested menu using arrows, edit HP, try an invalid quantity and cancel a popup. Vite excludes the entry point from production.

## Review a change at the table

- Act as A, select B and attack from the sheet, palette and token menu. Each path names the same participants and spends resources once.
- With B selected, right-click C and attack C. B remains selected. No persistent target survives.
- Cancel a multi-target spell. The original selection, draft and focus return. No resource was spent.
- Override the current NPC for a reaction and advance the turn. The arrow follows the new automatic actor.
- Open a PC sheet in one step. Open two instances of one bandit and verify that their HP stays independent.
- Find an out-of-range attack by name. Verify the explanation reveals only information available to that user.
- Use a narrow panel and keyboard to complete a task normally performed by dragging. Escape one level at a time.
