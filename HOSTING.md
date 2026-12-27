# Gummer multiplayer

Use Node 24 and run `npm ci`. For development, run `npm run dev` and open the Vite URL. It proxies the API and live connections to a backend it starts itself. Keep development on loopback. For production, run `npm run build` followed by `npm start`, then open http://127.0.0.1:3000. The server runs without a GM browser. Both commands use the same data directory by default. Run only one process per directory.

On first start choose a password for **admin** at the terminal, or set GUMMER_ADMIN before starting the process. Use 8–256 characters. For unattended startup the variable is required on first run. Once the account exists, changing this variable doesn't reset it. Sign in with username admin and that password. Changing a password in Server accounts signs out all devices for that account.

For Docker Compose set GUMMER_ADMIN in a private .env file and run `docker compose up -d --build`. Compose uses a persistent volume at /data. Keep the volume when rebuilding.

## First session

1. Create a campaign on the homepage. The creator joins as GM. New campaigns have a presented Starting scene. Server admins manage users, membership and campaign metadata separately from their campaign roles.
2. In the campaign click your name and role, then **People & invites**. Pick a role and generate 1–12 links. Send a different link privately to each person. GM invitations confer full campaign access. Keep unused links private or revoke them. Only successful acceptance consumes a link.
3. Recipients create an account or sign in and join. Signed-in recipients confirm acceptance. Registration is open. Accounts without memberships see no playable campaigns. Admins can also add users manually in the campaign details on the homepage.
4. Players can take any unowned standard or 5e player character, or create their own. Use NPC types for private characters. Use **Share** on a PC to grant or remove explicit owner rights. Use the session menu to switch characters. The active PC receives a linked token on the presented board if one doesn't already exist.
5. Open a scene as GM and use the session menu to present it. Optional X and Y are world coordinates snapped to the grid. Players follow presented boards. A visible token linked to an owned player character also grants board access. A direct scene denial takes priority. Use **Share** to grant access to the scene document separately. Removing the last qualifying token removes automatic access unless the board is presented or shared.
6. Return via the home URL and choose a campaign. Sessions last up to 30 days. Sign out on shared devices.

## Upgrading

Stop the old server and back up the entire data directory including assets and SQLite sidecars before upgrading. Old GM and player URLs no longer authenticate. With the previous GUMMER_ADMIN environment variable set, the first launch uses its value as the initial admin password. Have existing players register from the home URL. Expand each campaign in administration, select the matching account on each legacy row (including the GM), verify the role and save. This preserves the membership ID used by ownership and sharing. Adding a new membership instead will not carry over those rights.

Browser-only campaigns remain in their original browser and origin. Append /?offline=1 to the original site origin to open the local collection. Use **Export for server**, then **Import campaign** as admin. This creates an independent copy. Treat exports as private. Offline HTML remains a standalone option.

## Remote access

HOST defaults to 127.0.0.1, PORT to 3000 and DATA_DIR to ./data. Keep data outside dist. Use an HTTPS reverse proxy or tunnel to the production port, forward WebSocket upgrades for /live and set PUBLIC_ORIGIN to the exact public browser origin without a trailing slash. Open that public origin before generating invitations. Loopback links only work on the host. No public address is provisioned automatically.

Campaign deletion removes campaign records and access. Uploaded asset files can remain on disk. Back up the whole data directory with the server stopped.


## Playing and preparing

- From the session menu, choose **Preview as** for a read-only tab showing a player's live campaign data. Close the preview tab to return to the GM window.
- Select a token and choose **Hide** or **Reveal**. A hidden token is dimmed for GMs and omitted from player and spectator updates.
- In Notebook, type `/GM Section` to wrap a block. Type `/Exit GM Section` on a new line inside the section to resume public writing. The host hides the entire container. Linked pages and embedded databases retain their own sharing permissions. Previously shared content cannot be recalled from someone who already saw it.
- Players can create notes, databases and items under their owned characters. **Choose character** handles character creation separately.
- Expand **5e Revised · Library** to browse the package databases. Search with Ctrl+P and use @ in a document to insert a read-only reference. **Customize in campaign** makes a separate editable copy for the GM. Existing equipment retains its original type. New equipment uses Item with a category.
- Open Panels for campaign Chat and Tabletop Combat. Spectators can read shared messages. Dock or float panels and use Notecards for personal page, section and library references. Positions, folding and sizes are local preferences. Token drag previews use the live connection and are never saved to the campaign.
