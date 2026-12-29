# Interaction audit

## Placing people and creatures on a board

**Scope.** This first review compares the [current journeys](JOURNEYS.md) with the placement controls available to a GM. Story references identify written scenarios. They tell us nothing about usage frequency.

**First place to investigate.** In [the roadside ambush](journeys/J6.md), the GM knows where the six bandits belong. Repeat lets them choose those six locations. **Place multiple at center…** asks for a count and arranges a group around the center. That leaves a second positioning task for this ambush. None of the current journeys ends with a need for that arrangement.

### Where the controls differ

| Control | Evidence in the tree | What the route contributes |
| --- | --- | --- |
| Drag from Entity Browser | [S6.2–3](journeys/J6.md) | The GM has already found the creature and can see its destination. |
| Place on Board from a package entry | [S6.1](journeys/J6.md) | The decision starts while reading the monster's statistics. |
| Place here on empty ground | [S6.4](journeys/J6.md) | The GM picks the location before looking up the creature. |
| Place on board from a character sheet | [S7.7](journeys/J7.md) | A character is already open when the GM decides to put them on the map. |
| Shift or Repeat | [S6.5–6](journeys/J6.md) | One choice of creature, several deliberate positions. Repeat also works without holding a key. |
| Duplicate a token | [S6.7](journeys/J6.md) | Starts beside an existing guard. No second search. |
| New marker or image drop | [S7.1–3](journeys/J7.md) | Both work before a character exists. Only the first asks for details up front. |
| Scene Objects placement | [S9.2, N9.1](journeys/J9.md) | The GM can assemble a cast in Notebook. The chooser draws from campaign pages and starts the token at the board origin. |
| Present to players | [S3.2–4, N3.2](journeys/J3.md) | Brings the party over together. Existing tokens stay where they are. |

### Where the current tree is silent

| Control | Closest comparison | What to watch for in play |
| --- | --- | --- |
| Entity Browser **+** | Dragging the same row | Does the GM want the character immediately at the center? Can they predict what the plus does? |
| **Place at center** during placement | Clicking a destination after choosing Link or Instance | Does anyone use this to complete placement without pointing at the map? |
| **Place multiple at center…** | Repeating placement or duplicating a neighbor | Does the GM keep the initial group together, rearrange everyone, or abandon the prompt? |
| X and Y cells in **Scene Objects** | Moving a token on the board | When someone knows a destination, do they know it as coordinates? |
| Explicit numbers in **Present to players** | Choosing the entrance in J3 | J3 establishes a reason for a shared arrival point. How does the GM determine the numbers for that point? |

The quantity prompt accepts 1–30 and lays out a group using grid step and token size. The two coordinate surfaces have different effects. Notebook edits a particular placement. Presentation sets a starting point for missing party tokens. The **New marker** dialog asks for appearance and status and uses the clicked point or the center.

### How to repeat this review

1. Read the stories first. List where each person starts, what they already know and what counts as finished.
2. Inventory the controls separately. Compare outcomes, including input method, permissions, shared state and work left after the action.
3. Preserve gaps. If a play session reveals a missing goal, add that situation to the journey and revisit the comparison. A silent row alone gives no reason to remove a control.

**Source** · [Entity Browser](src/entityUI.ts) · [Placement](src/placement.ts) · [Board menus](src/tabletop.ts) · [Scene Objects](src/sceneObjects.ts) · [Session](src/hosted.ts) · [Party placement](server/party.mjs)
