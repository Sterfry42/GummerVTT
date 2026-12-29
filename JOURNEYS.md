# User journeys

[Set up a campaign](#j1-set-up-a-campaign) · [Join a game](#j2-join-a-game) · [Bring the party into a scene](#j3-bring-the-party-into-a-scene)

These outlines describe what people can do in Gummer today. The paths below come from reading the hosted client and server code. The motivations and expectations are plausible scenarios. These examples do not report usability test results.

## Writing a journey

- **Start with a motivation.** Give the actor a reason to sit down, a starting state and a point at which they could happily stop. Name the journey after that goal.
- **Follow the code.** Trace the visible entry point through the action to the resulting state. Check defaults, role, permissions and saved state where they change the experience. Link the relevant source beside each journey. Verify uncertain behavior in the running app before describing it as fact.
- **Write a tree.** Indent shared steps once. Fork when the person changes intent, tries a different route or encounters a different circumstance. Siblings are alternatives. A later step at the parent level can continue from any branch that reached it. Allow early exits.
- **Keep the leaves small.** Use the labels below. Put further steps under a branch, never under a leaf. If several routes work, give each a sister story.
- **Consider attention.** What does this person need right now? Record details that help them decide, compete for attention or become relevant later.
- **Keep it current.** Update paths when behavior changes. Keep IDs stable when moving a story. Retire obsolete IDs without reusing them. Leave dispositions, proposed fixes and priorities out of the tree.

| Leaf | What to write |
| -- | -- |
| **S…** | An intention, the route taken and the outcome the person can see. In S1.4, the first number identifies the journey. |
| **N…** | A plausible attempt, the expected result, what happens instead and what remains undone. The path can end even if another route works. A mismatch alone says nothing about whether the design should change. |
| **Note** | One relevant observation tied to this point in the path. State any condition that changes its meaning. |
| **Question** | Optional. Keep a specific uncertainty that needs user feedback or a decision. Resolve code questions while tracing the path. Replace answered questions with the resulting observation or remove them. |

## J1 Set up a campaign

**Motivation.** A first-time GM wants a place to prepare Friday's game. Having enough material to run the opening tavern conversation is a good stopping point.

**Starting state.** The hosted server is running. Its administrator has credentials and no campaigns. They will GM this game.

- The admin signs in and reaches **My campaigns**.
  - **Note** — The empty shelf suggests opening an invitation or refreshing after being added. This person is here to start the group.
  - **N1.1** — Looking for a way to start a group, the admin expands **Join a campaign**. It asks for an invitation link. They have no campaign to invite anyone to yet.
- They expand **Server administration**, enter *The Forgotten Kingdoms* and choose **Create campaign**.
  - **S1.1** — The admin wants to start writing immediately. A name is enough to enter the new campaign as GM.
  - **N1.2** — The GM wants to choose a game system before entering. The creation form only takes a name, so they enter without making that choice.
- On first entry, the GM sees the campaign page in Notebook.
  - **Note** — The page includes Summary, Player Characters, Campaign Pages and Sessions. A separate **Starting scene** already exists. The hosted campaign starts with a blank board. The offline sample has a populated map.
  - **Branch — Decide which rules to use**
    - **Note** — Registered packages start enabled. The session control shows the user's name, role and online count.
    - **S1.2** — Running a homebrew game, the GM opens the session control and unchecks **5e Revised** under **Packages**. The dialog closes with the change submitted.
    - **S1.3** — After deciding to use 5e after all, the GM reopens the same control and checks **5e Revised** to enable it again.
    - **N1.3** — The GM returns home to change packages where they created the campaign. Server administration offers campaign and membership controls. They cannot change packages there.
    - **Question** — When a GM sees their name, role and online count, what would they expect to find behind that control?
  - **Branch — Start with the room**
    - The GM switches to Tabletop and sees **Starting scene**. They want to call it *The Drunken Dragon*.
      - **S1.4** — They click the gear, edit **Scene name** and choose **Save name**. The board and its page now share the new title.
      - **S1.5** — They right-click empty board space and choose **Scene settings** to reach the same name field.
      - **S1.6** — They press Ctrl+Shift+P on the full board and run **Scene settings** to reach that field by keyboard.
      - **N1.4** — They click the scene name to edit it. The picker lets them find, create or import scenes. The title is unchanged.
    - The GM wants the map grid to line up with the tavern floor.
      - **S1.7** — From **Scene settings** they use **Upload map**, then return to **Grid & snapping** to adjust the grid.
      - **N1.5** — They right-click the scene in the sidebar and open **Page settings**. They can change its title there, but cannot adjust the grid.
  - **Branch — Start with the conversation**
    - **S1.8** — The GM writes the innkeeper's opening line and a rumor in Summary. They have enough for Friday and stop here.
    - **S1.9** — They open **Starting scene** in Notebook, change the document title and write the rumor there. **Open scene** takes them to the board with the same title.
    - **N1.6** — They write the rumor on an ordinary page called *The Drunken Dragon*. Later they create a Tabletop scene with that name and open its notes expecting the rumor. The notes are empty. Their writing is still on the original page.
    - **Note** — The last two paths differ at the moment the GM chooses where to write, well before they look for the rumor.

**Source** · [Lobby and packages](src/hosted.ts) · [Campaign outline and navigation](src/storage.ts) · [Board defaults](src/model.ts) · [Page actions and palette](src/main.ts) · [Board actions and settings](src/tabletop.ts)

## J2 Join a game

**Motivation.** A friend wants to join Friday's game as Rowan and be ready when the GM starts.

**Starting state.** The GM has a hosted campaign. The friend is joining as a Player. The GM may already have prepared Rowan.

- The GM opens the session control, chooses **People & invites**, selects **Player** and creates invitations.
  - **S2.1** — Inviting two friends, the GM requests two links and copies a separate link for each person.
  - **N2.1** — The GM sends one link to the group. After the first friend accepts, the second opens it expecting the same invitation. The lobby no longer offers that campaign through the used link.
  - **Note** — The copy dialog tells the GM each link works once. The second friend never sees that dialog.
- With an unused invitation, the friend reaches the campaign and role confirmation.
  - **Branch — Open the link while signed out**
    - **S2.2** — New to this server, they choose **Create account & join** and enter the campaign.
    - **S2.3** — They already have an account from another game. **Sign in & join** adds the campaign to that account.
  - **Branch — Already signed in**
    - **S2.4** — They open the link, check the account shown by **Accept as** and accept the invitation.
    - **S2.5** — Already on **My campaigns**, they paste the full link into **Join a campaign**, choose **Join** and accept under their signed-in name.
    - **N2.2** — A friend sends the address from inside the campaign. The player pastes it into **Join a campaign**. The form asks for the GM's invitation link and they still lack membership.
- The player enters without an active character and sees **Choose your character**.
  - **S2.6** — Rowan is an unowned player character. **Take control · Rowan** makes the player Rowan's owner and activates Rowan.
  - **S2.7** — Rowan already belongs to this player. **Play as Rowan** activates the existing character.
  - **S2.8** — Nobody prepared Rowan. The player enters a name, chooses an available character type and selects **Create character**. The new character becomes active.
  - **N2.3** — The player wants to look around before deciding. Escape leaves the chooser open. **Campaigns** takes them back to the lobby, so they still haven't seen the workspace.
  - **Note** — A player who already has an active character can later open **Choose character** and cancel without changing characters.

**Source** · [Invitation and character dialogs](src/hosted.ts) · [Invitation redemption](server/accounts.mjs) · [Ownership and activation](server/party.mjs) · [New character handling](server/index.mjs)

## J3 Bring the party into a scene

**Motivation.** The GM wants everyone inside the tavern, with characters near the entrance and the innkeeper's secret still private.

**Starting state.** Players are connected with active characters. Tabletop is enabled. A different scene is currently presented. The tavern has no explicit access denials and its notes have not been shared.

- The GM opens the tavern board to check the entrance before bringing everyone over.
  - **S3.1** — They switch scenes to inspect the map. Players stay on the previous board while the GM prepares.
  - **N3.1** — Expecting the group to follow, the GM switches scenes and begins describing the tavern. The players are still looking at the previous board.
  - **Note** — The same action satisfies one intention and leaves the other unfinished.
- With the tavern open, the GM opens the session control, enters X and Y at the entrance and chooses **Present to players**.
  - **Branch — Where does Rowan arrive?**
    - **S3.2** — Rowan has no token here and the entrance is clear. The player follows the presentation to the tavern and finds Rowan in the grid cell containing the chosen point.
    - **S3.3** — Another token occupies that cell. Rowan appears in the next free grid cell to the right.
    - **S3.4** — The GM placed Rowan by the fireplace during preparation. Presenting the scene leaves Rowan there without adding another token.
    - **N3.2** — The GM expects the new coordinates to gather everyone at the door. Rowan already has a token by the fireplace and stays there. The party is still split.
  - **Branch — What can the player read?**
    - **S3.5** — The GM wants the party to see the map while keeping the innkeeper's secret private. Players receive the board without the unshared scene document.
    - **N3.3** — A player expects to reread a public rumor the GM wrote in the scene notes. They can see the board, but presenting it alone hasn't given them the document.
- Later the GM presents a different scene.
  - **S3.6** — A player with a visible owned character token left in the tavern can still access that board.
  - **N3.4** — The GM expects the tavern to disappear from everyone's available boards. A player whose visible character token remains there still has access.
  - **Note** — Following the GM to a new board and losing access to the old one are separate events.

**Source** · [Presentation controls and following](src/hosted.ts) · [Party placement](server/party.mjs) · [Board visibility and shared content](server/world.mjs) · [Application of session changes](server/index.mjs)
