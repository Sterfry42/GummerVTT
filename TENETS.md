# Gummer design tenets

Imagine holding up a deck of notecards and saying, “This is my character.” One card describes a class, another a background, and a handful describe spells and gear. You can read any card, rearrange the deck, or put a card on the table and use it.

Gummer should feel that direct, both when planning a campaign and when playing it.

These are design rules for new work. The [README](README.md) describes shipped behavior. General local columns, character composition through databases, and derived tables below describe the direction we're building toward. Existing campaigns can still use dedicated fields and name-based lookups.

## Principles

1. **Write freely.** A blank page is useful immediately. Adding structure should let a GM turn a note into a playable object without losing the original writing.
2. **Make Notebook and Tabletop equal.** Give each its own interactions over the same campaign data. A player can manage a character from the sheet. A GM can understand and edit that character in Notebook. Neither workflow should require a trip through the other to keep them in sync.
3. **Put each fact in one place.** Ask what should change together and what should vary independently. That tells you where a value belongs.
4. **Reveal complexity in context.** Show the actions that matter for the current actor, selection and event. Keep deeper tools discoverable. Starting combat should leave the user's chosen workspace intact.
5. **Keep the table in control.** Let people inspect a result, trace its sources and make a ruling. When automation cannot interpret a rule, preserve the description and offer manual resolution.
6. **Keep Gummer useful across systems.** Build shared tools for writing, organizing, referencing and playing. Let packages define what a particular game means by a level, an attack or a successful roll.

## How the pieces fit

| Piece | Responsibility |
| --- | --- |
| Page | Gives a reusable thing a stable identity. A character, spell, scene or campaign can be a page. |
| Block | Holds content within a page. A paragraph, image, table or embedded database view belongs here. |
| Type and template | A type describes how Gummer interprets a page. A template supplies its starting structure. Campaigns and packages can define types. |
| Database | Organizes pages through membership and references. Each entry describes one membership. |
| View | Selects, sorts and presents the same underlying entries. Hiding a row leaves its membership intact. |
| Entity | Presents a page through its type, for example as a character sheet or item card. Edits go back to the underlying data. |
| Token | Represents a placement on a board. It owns position and may link to a page or carry instance state. Two goblins can share a definition and take damage independently. |
| Package | Supplies reusable pages, types, presentation and game rules. A campaign chooses packages and owns its play state and customized copies. |

Use stable page and block references so renaming a card preserves its links. Make the difference between **link** and **copy** visible. A link follows edits to the source. A copy gets its own identity and can diverge. Imported provenance should never silently override a campaign's edited mechanics.

## Where a fact belongs

| Ask | Store it in | Example |
| --- | --- | --- |
| Does it describe the object wherever it appears? | Page content or properties | A shield's armor bonus |
| Does it describe this object's place in a collection? | A local column on the database entry | McGummer has the shield equipped |
| Does it describe a single placement? | Token or instance state | This goblin's position and wounds |
| Can it be calculated from other facts? | A derived value with traceable inputs | McGummer's current armor class |
| Is it just how someone wants to see the data? | View settings | Show equipped items first |

A **local column** is local to the entry. All views of that entry see the same value. A second entry pointing to the same page can have a different value. Removing a reference removes that membership and its local values while preserving the referenced page.

Use ordinary tables for freeform notes. Reach for a database when the collection needs identities, relationships, filtering or calculations. Prefer a filtered view of existing entries over another list that someone has to maintain.

## Worked example — McGummer's deck

Start with a character page and a database of references. The Type column comes from the linked page. Level, Equipped and Prepared belong to each entry.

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
3. The package decides which bonuses apply and how they stack. A derived table can show each contribution and link back to its source. With base AC 12 and a shield bonus of 2, the sheet shows 14.
4. The sheet, action preview and hosted resolution use the same rules. The server checks permissions and resolves shared actions against authoritative state.
5. Unequipping the shield removes its contribution. Recomputing from the inputs returns AC to 12, even after saving and reopening the campaign. A manual override remains identifiable and removable.

The same pattern covers **grants** (what a page gives you), **modifiers** (what it changes) and **activities** (what it lets you do). Follow explicit mechanical relationships. Packages should handle repeated sources and circular grants deliberately.

## Questions for a change review

- Can someone explain the feature using pages, entries, views and rules? What requires a new concept?
- Which edit should affect everyone referencing a page, and which should affect just one entry or token?
- Can I edit in either interface, switch views, reload and see the same result?
- Can a player tell why an action is available or where a number came from, within their permissions?
- What happens to existing campaigns, customized copies and unresolved links when this changes?
