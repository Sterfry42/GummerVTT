# User journeys

- [J1 Set up a campaign](journeys/J1.md)
- [J2 Join a game](journeys/J2.md)
- [J3 Bring the party into a scene](journeys/J3.md)
- [J4 Have a wizard ready for a late arrival](journeys/J4.md)
- [J5 Get a spell ready before the door opens](journeys/J5.md)
- [J6 Prepare a roadside ambush](journeys/J6.md)
- [J7 Improvise a ferryman during play](journeys/J7.md)
- [J8 Divide the spoils before leaving camp](journeys/J8.md)
- [J9 Return to the road after the party changes sides](journeys/J9.md)
- [J10 Catch the raiders without freezing an ally](journeys/J10.md)

[Review of placement controls](INTERACTION_AUDIT.md)

These outlines describe what people can do in Gummer today. The paths below come from reading the hosted client and server code. The motivations and expectations are plausible scenarios. These examples do not report usability test results.

## Writing a journey

- **Start with a motivation.** Give the actor a reason to sit down, a starting state and a point at which they could happily stop. Name the journey after that goal.
- **Write independently of feature coverage.** Sketch the situation and likely attempts before looking through menus. Never invent a motivation to account for a control. Record uncovered controls in the [interaction audit](INTERACTION_AUDIT.md).
- **Follow the code.** Trace the visible entry point through the action to the resulting state. Check defaults, role, permissions and saved state where they change the experience. Link the relevant source beside each journey. Verify uncertain behavior in the running app before describing it as fact.
- **Write a tree.** Indent shared steps once. Fork when the person changes intent, tries a different route or encounters a different circumstance. Siblings are alternatives. A later step at the parent level can continue from any branch that reached it. Allow early exits.
- **Keep the leaves small.** Use the labels below. Put further steps under a branch, never under a leaf. If several routes work, give each a sister story.
- **Consider attention.** What does this person need right now? Record details that help them decide, compete for attention or become relevant later.
- **Keep it current.** Update paths when behavior changes. Keep IDs stable when moving a story. Retire obsolete IDs without reusing them. Leave dispositions, proposed fixes and priorities out of the tree.

| Leaf | What to write |
| --- | --- |
| **S…** | An intention, the route taken and the outcome the person can see. In S1.4, the first number identifies the journey. |
| **N…** | A plausible attempt, the expected result, what happens instead and what remains undone. The path can end even if another route works. A mismatch alone says nothing about whether the design should change. |
| **Note** | One relevant observation tied to this point in the path. State any condition that changes its meaning. |
| **Question** | Optional. Keep a specific uncertainty that needs user feedback or a decision. Resolve code questions while tracing the path. Replace answered questions with the resulting observation or remove them. |

## Adding a journey

Give the next journey its own file under `journeys/` and link it above. Keep the branches unnumbered. Use separate S and N sequences within the journey. Link back to a shared path when the same task comes up again. For example, the wizard's handoff in J4 continues in J2.

Vary the starting situation when it affects the decision. A GM preparing six enemies alone can stop to browse. A GM improvising in front of players may only need a name on the map. Include the point where either could finish, even when that leaves most of the interface untouched.
