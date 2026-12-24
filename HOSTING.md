# Gummer headless server

One Node 24 process serves the browser client, HTTP API and WebSocket at the root of one origin. No GM browser needs to stay open. Use one process per data directory. SQLite holds the hosted campaign and identities, with image files stored alongside it.

## Docker Compose

In a fresh checkout, create a private .env file once. This command leaves an existing .env alone.

```sh
test -f .env || (umask 077 && printf 'GUMMER_ADMIN=%s\n' "$(openssl rand -hex 32)" > .env)
docker compose up -d --build
```

Use the GUMMER_ADMIN value from .env to host campaigns. Never send that key to players. Open http://127.0.0.1:3000 on the host. Compose publishes to loopback and persists the campaigns volume at /data. Stop with `docker compose down`. Removing the volume deletes the hosted data.

## Node without Docker

Use Node 24 and run the following in the checkout. Set GUMMER_ADMIN to a long random secret in the process environment. The server refuses to start without it.

```sh
npm ci
npm run build
npm start
```

The defaults are HOST=127.0.0.1, PORT=3000 and DATA_DIR=./data. Keep this directory outside dist. For a manual backup stop the service and copy the entire data directory, including the assets folder and any SQLite sidecar files.

## Connecting from other devices

For a tunnel or HTTPS reverse proxy on the same machine, point it to http://127.0.0.1:3000 and pass WebSocket upgrades for /live. Set PUBLIC_ORIGIN in .env for Compose, or in the Node service environment, to the exact browser origin, for example https://game.example.org without a trailing slash. Restart the server and open that URL before hosting. Use HTTPS for remote play. A link with 127.0.0.1 only works on the server machine. No tunnel or public domain is provisioned automatically.

## First session

1. Create a local campaign or choose an existing one. You can continue preparing it after hosting. From Campaigns expand **Multiplayer · Join or host**. Choose **Export for hosting** if moving from an offline file, another browser or another origin. The JSON contains the campaign's private content.
2. At the server URL, expand the same panel. Select a campaign from this browser or choose the export file. Enter the server admin key and choose **Host campaign**. This creates a separate copy. Later offline changes do not sync.
3. Bookmark the private GM address using **Session → GM link**. It is the credential for returning to this copy. The admin key creates campaigns and cannot recover a lost GM link.
4. Open **Session → People & invites**, enter a name, select Player or Spectator, optionally set a password, and create the link. Deliver the individual link privately. Anyone with the link and any required password can use that identity. Revoke it in the same menu to disconnect all its sessions.
5. Select a scene and choose **Share**. Give Everyone view access. Select each character page and give its player owner access. Share referenced equipment separately if the player needs its details. Drag a token on the shared board. For a summon or a standalone token, select it as GM and use **Control**. Open the entity drawer to place linked tokens.
6. Open the same campaign from a second browser using an invite. Players can also paste their full invitation into the home menu. A bare server URL opens the home screen.

## Permissions and scope

All campaign pages start hidden. Each page checks a named grant, then Everyone, then its parent. None explicitly denies inherited rights. View reads the page, control adds movement, edit adds editing to view, and owner grants both. Only GMs assign rights. Spectators can only view shared material. A per-token assignment overrides page control. A player still needs access to the scene. The GM can see every page including player notes. Shared scenes expose every token's name, appearance and position. Sharing a page exposes all its content, including text written about other pages. Keep GM secrets on separate unshared pages.

## Playing and preparing online

Notebook and Tabletop use the same workspace as local campaigns. Use Notebook for rich text, databases, custom page types, the 5e compendium and character sheets. In Tabletop, open scene settings to upload a map or change the grid. Each browser remembers its layout per identity. Switching scenes only changes your own view.

GMs manage scenes, package settings, page types, permissions and invitations. Players can create personal pages and characters visible to themselves and the GM. Share these explicitly to show them to others. The Session menu shows who's online and the latest ten shared rolls. The server retains thirty. A GM can export campaign content from this menu. Keep a separate data directory backup to preserve invitations and permissions.

## Saving and conflicts

The server accepts campaign uploads and individual WebSocket messages up to 64 MiB. It saves accepted changes in SQLite and stores uploaded images on disk. A stale page, scene or template revision rejects the entire batch. Coordinate edits to the same page. After a conflict, the workspace reloads the server version. GMs can use **Session → Download unsaved copy** to recover the most recent rejected edit before reloading the browser. There is no offline queue or automatic merge. Check the saved status before leaving.

Block visibility, fog of war, synchronized GM scene switching and automated backups remain outside this release.
