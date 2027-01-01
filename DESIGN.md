# Designing Gummer

Gummer is a creative workspace for writing, organizing and playing tabletop games. It should feel as precise as a good editor and as inviting as a table with room for one more player.

Imagine holding up a deck of notecards and saying, “This is my character.” One card describes a debt. Another lists equipment. There’s a sketch, a spell, and a note about a promise to a friend. Together they make sense to the player, who can spread them out, change one, or hand a card across the table. That freedom is the starting point for design decisions.

## The power belongs to the user

A player should be able to explain where a number came from. Show the inputs, the rule and the result at the point where they matter. Let the table inspect rules, customize content and override automated outcomes. Make the consequences of an automated action clear before committing scarce resources or changing someone else’s character.

When a player tries to catch a falling ally with a fishing net, the table may need only a roll and a ruling. Leave room for both. Respect the boundaries of what each participant may see and change.

## Write freely, add structure progressively

A sentence is useful the moment it is written. Avoid asking for a schema, category or finished identity before someone can capture an idea.

Use this journey as a design goal. A shopkeeper starts as a paragraph in session notes. When the party returns, the GM promotes the paragraph to a page and leaves a link in the original notes. The shopkeeper gains a character type, then an inventory. Eventually the GM places the shopkeeper on the map. At every step, the old description and its connections should survive. The GM may also stop after any step.

## Depth does not require complexity

Combine small concepts with predictable behavior. A collection of spells, a shop inventory and a character’s pack can all use references and views. Quantity belongs to a particular holding. A new feature should earn a new object model by showing where the existing concepts fail.

## Put each fact in one place

Ask what should change together and what should vary independently. Give every relationship a clear owner. A second copy of the same shield can be in a different pack. Two views of one pack should agree about its contents.

| Ask | Store it in | Example |
| --- | --- | --- |
| Does it describe the object wherever it appears? | Page content or properties | A shield's armor bonus |
| Does it describe this object's place in a collection? | A local column on the database entry | McGummer has the shield equipped |
| Does it describe a single placement? | Token or instance state | This goblin's position and wounds |
| Can it be calculated from other facts? | A derived value with traceable inputs | McGummer's current armor class |
| Is it just how someone wants to see the data? | View settings | Show equipped items first |

A type gives a page meaning. A template helps someone begin. A sheet presents a page, a view presents a collection, and a token has a place on the board. Someone should be able to change the presentation without disturbing the things it represents.

## Complexity reveals itself in context

Start with the task, the user’s role, the workspace, the selection, the current actor and any active event. Right-clicking a target should offer relevant actions while keeping the acting character clear. Put less frequent commands in a predictable menu and make them searchable.

Preserve the user’s arrangement, focus and unfinished work when context changes. A new turn may highlight an action. Taking over the screen costs the player their place.

## Creation and play are equals

A GM writing an encounter should be able to check the board. A player in the middle of a turn should be able to read a rule or record a clue without losing the scene. Design each experience around real work that can be completed there. A shared edit should never need manual transcription between them.

## Give information a consistent identity

Carry a recognizable name, portrait and context between a link, a card, a sheet and a token. Show which source an edit will affect. Link when changes should travel, copy when the new object should diverge, and distinguish a particular encounter instance from the definition that created it. Make it clear whether removing something removes a reference, an instance or the source itself.

## Make the abstract feel tangible

Let people pick up, place and rearrange things. Show a destination and the likely result before release. A drop onto a board suggests placement, while a drop into a reference collection suggests keeping the source nearby. Give keyboard and touch users ways to accomplish the same tasks. Provide cancellation and recovery.

Use modern typography, quiet surfaces and clear focus. Keep common information close together and give reading space to prose. Let alignment, proximity and responsive feedback convey physical relationships. Leave out ornamental borders, fake materials and decorative clutter.

## Build for the unexpected

Try the design with a mystery solved through interviews, a ship crew that shares resources, or a game with no combat or levels. Keep ruleset assumptions with the rules that need them. A group should be able to combine tools, add homebrew rules or run an entire session with notes and dice.

## Utility can be joyful

A die landing, a card settling into place or a visit from McGummer can give the application warmth. A small surprise should reward attention without demanding it. Keep effects brief, optional and inexpensive. Respect reduced motion, sound preferences, readability and the user’s concentration. Important feedback must remain understandable with every effect turned off.

## Inspirations

| Inspiration | What to borrow |
| --- | --- |
| Visual Studio Code | Rearrangeable panels, keyboard navigation, searchable commands, customization and visual restraint |
| Obsidian | Connected writing, backlinks, organic organization and personal ownership of knowledge |
| Notion | Composable blocks, approachable properties and several views of one collection |
| Super Mario Maker | Direct manipulation, immediate previews, contextual controls and playful creation |
| Foundry VTT | Extensible rules, mechanical depth and automation for complex play |
| Roll20 | An approachable shared table that a new participant can join and understand |
| Traditional tabletop gaming | The flexibility of paper, dice, handwritten notes, a GM screen and improvised notecards |

## Meet users where they expect to act

Start with the object and the task. Where will someone look first, what have they selected, and what is still unknown? Give visible controls, contextual menus, keyboard commands and direct manipulation the same outcome. Each path should reuse the information already in front of the user.

## Let users express their intentions

Use verbs that fit the situation. “Add item”, “Prepare spell”, “Give to” and “Show breakdown” tell players what they can do. Ask for a recipient only when the destination is still unknown.

## Make consequences understandable

Distinguish changing a shared original from customizing a copy. Say what moves, what stays linked and what a removal affects. Let people trace a changed total back to the contributing entries.

## Make experimentation safe

Keep drafts while someone checks a reference. Let them cancel before committing. Prefer a scoped undo, a repair action or a layout reset. Explain irreversible losses before confirmation. Recovery must respect work done by other participants.

## Make complexity contextual

Show the usual action first. Put occasional choices in context menus or settings. Hide irrelevant actions. If a player explicitly looks for an unavailable action, explain the next step when doing so is safe.

## Design review

- What can someone accomplish with just a sentence? What survives when they add structure?
- Can the user tell what is shared, what is personal and who can see the result?
- Which source changes, and how will the table inspect or override that change?
- Can the user predict a drop, cancel it and perform the action without dragging?
- Can someone finish the task while keeping their place in either workspace?
- Does the interaction still work in a narrow dock, with a keyboard, with motion disabled and in a different game system?
- Which control or decoration could we remove without hiding a capability?

## Where Pages meet package code

**The duplication test is an acceptance criterion.** Create an ordinary Page with a new title and ID, the same Page Type, content, references and configured instances. Given the same actor, resources, targets and choices, it must offer the same mechanics. A new spell with Cone of Cold’s content should still request a Constitution save in a 60-foot cone, roll 8d8 cold damage and scale by slot level. Test it without the original import key. The title can change what appears in search or chat.

- **Layer 0** supplies the application, Page Type interpretation and package implementations. A package may understand how spells consume slots. It should never branch on the name of a particular spell.
- **Layer 0.5** contains package-owned definitions. A Rule is a protected, linkable reference. An Ability is a protected definition with a stable package identity, description and configurable instance fields. Only Abilities support instantiation here. Copying a containing Page keeps the Ability binding and gives its values an independent home.
- **Layer 1** contains campaign content. A spell, class, species, item or creature can grant several Ability instances. The source controls availability. The Ability owns the configuration for each use. Collection columns describe the relationship.

Statistics describe state. Abilities describe possible changes to state. Notebook stores authored expressions such as `8d8`. A package can preview a cast without rolling or spending a slot. At execution time it uses the actor and the player's choices to build the action. Multiple Abilities on one Page remain independent offers. The table can resolve unsupported instructions manually.
