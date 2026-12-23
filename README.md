# Gummer VTT

A single-browser, local-first tabletop. Start on Emberfall Crossing or choose **New blank board** from the board title menu. No account or server required.

## Run

Use Node 22.18+ or 24 and npm.

```sh
npm ci
npm run dev
```

- `npm test` runs the board model tests.
- `npm run build` type-checks and builds the static app in dist.
- `npm run offline` also bundles the sample art, font and app into dist/Gummer.html. Open the file directly in a modern browser.

## Around the table

Use the image tool to load a PNG, JPEG or WebP map. Grid settings control square size, offsets, opacity and snap. Changing the grid keeps token centers in world coordinates. Drag a portrait file onto the board or use **Add token**. Select a token in the list to edit its name, art, ring and size. The crosshair finds it on the map.

| Action | Control |
| --- | --- |
| Pan | Drag empty space, use hand mode or right-drag |
| Zoom | Wheel, pinch or +/− |
| Select, pan, measure | V, H, M |
| Edit | Double-click a token or click its row |
| Snap | S toggles, Alt-drag bypasses once |
| Add, duplicate, delete | T, Ctrl/Cmd+D, Delete |
| Undo, redo | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z |
| Recenter | F |

IndexedDB autosaves one current board per browser origin. Export a .gum file before changing boards, switching devices or clearing browser storage. Local file storage differs by browser. The board menu imports saves. Version 1 stores JSON with uploaded images inline and built-in art by key. The last 50 changes can be undone until reload.

## Structure

- src/model.ts owns versioned data, identity, placement and import validation. Positions are token centers in world pixels. The model can run without a DOM.
- src/view.ts renders the active Board in a Phaser scene. Camera, selection, active gestures and the decoded image cache are local to the view.
- src/main.ts coordinates UI actions, snapshots and history. src/storage.ts handles IndexedDB.
- A future scene page can reference the board ID and use its token collection for a linked table. Optional character references should remain distinct from token IDs so two appearances can share a character. No page editor, multiplayer, roles, walls or rules engine yet.

## Assets

Sample environment and portraits generated for Gummer. UI uses Lucide and Manrope. See THIRD-PARTY.txt for dependency notices.
