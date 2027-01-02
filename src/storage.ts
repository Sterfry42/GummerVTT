import { bind, migrateToken, syncToken } from "./entities.ts";
import {
  DocumentMap,
  locate,
  embedded,
  snapshot,
  type Instance,
} from "./instances.ts";
import { upgrade } from "./membership.ts";
import { isType, personalType } from "./packages/policy.ts";
import {
  cell,
  section,
  table,
  words,
  setImage,
  readSheet,
  seedDocument,
} from "./sections.ts";
import {
  newView,
  install,
  fresh,
  remapLinks,
  builtins,
  type Schema,
} from "./catalog.ts";
import { newBoard, parseBoard, type BoardData } from "./model.ts";
import {
  definition,
  types,
  uid,
  block,
  template,
  walk,
  clonePages,
  descendants,
  type Doc,
  type Page,
  type View,
} from "./packages/registry.ts";

const stores = [
  "pages",
  "documents",
  "boards",
  "assets",
  "references",
  "settings",
  "relations",
  "definitions",
] as const;
type Store = (typeof stores)[number];
export type Write = [Store, string, unknown?];
const request = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
export const assets = new Map<string, string>();
const reverse = new Map<string, string>();
export function assetId(data: string) {
  if (!data.startsWith("data:image/")) return data;
  const existing = reverse.get(data);
  if (existing) return existing;
  const key = "asset:" + uid();
  assets.set(key, data);
  reverse.set(data, key);
  return key;
}
function extract(b: BoardData) {
  b.background = assetId(b.background);
  for (const t of b.tokens) t.art = assetId(t.art);
  return b;
}
export function portable(b: BoardData) {
  const copy = structuredClone(b);
  copy.background = assets.get(copy.background) ?? copy.background;
  for (const t of copy.tokens) t.art = assets.get(t.art) ?? t.art;
  return copy;
}
export type Navigation = {
  active: string;
  tabs: string[];
  closed: string[];
  collapsed: boolean;
};
export type Layout = Navigation & {
  tabletop?: boolean;
  other?: Navigation;
  selected?: Record<string, string>;
  views: Record<string, View>;
  light: boolean;
  theme?: string;
  disabled?: Record<string, string[]>;
  libraries?: string[];
  panels?: Record<string, import("./panels").Placement>;
  activityRight?: boolean;
  navigationFilter?: Record<string, string>;
  dockSizes?: Record<string, { size?: number; ratio?: number }>;
  notecards?: Record<string, import("./notecards.ts").Card[]>;
  pins?: {
    page: string;
    heading?: string;
    blockId?: string;
    folded?: boolean;
    dock?: "left" | "right" | "bottom";
    height?: string;
  }[];
  sessions?: Record<
    string,
    Navigation & { tabletop?: boolean; other?: Navigation }
  >;
};
export interface WorkspaceWriter {
  save(batch: Write[]): void;
  gm: boolean;
  busy: boolean;
  event?(board: string, command: import("./events.ts").Command): void;
  choose?(): void;
  control(board: string, token: string): void;
  previewMove?(
    board: string,
    token?: string,
    point?: import("./model.ts").Point,
  ): void;
  ink?(board: string, edit: import("./layers.ts").InkEdit): void;
  moveGroup?(
    board: string,
    from: { id: string; x: number; y: number }[],
    dx: number,
    dy: number,
  ): number;
  move(
    board: string,
    token: string,
    x: number,
    y: number,
    flipped?: boolean,
  ): void;
}
export class Workspace {
  remote?: WorkspaceWriter;
  constructor(remote?: WorkspaceWriter) {
    this.remote = remote;
    this.pages.lookup = (id) => this.owner(id)?.instance;
    this.docs.lookup = (id) => this.owner(id)?.instance.doc;
    this.docs.update = (id, doc) => {
      const found = this.owner(id);
      if (!found) return false;
      found.instance.doc = doc;
      return true;
    };
  }
  owner(id: string) {
    return id && !this.pages.registered?.(id)
      ? locate(this.pages.values(), this.boards, id)
      : undefined;
  }
  register(instance: Instance, parentId: string | null) {
    const { doc, origin, ...page } = instance;
    page.parentId = parentId;
    page.createdBy = this.user;
    page.revision = 0;
    this.pages.set(page.id, page);
    this.docs.register(page.id, doc);
    this.dirty.add(page.id);
    return page;
  }
  events: import("./events.ts").Combat[] = [];
  activePC?: string;
  referencePages?: Set<string>;
  refreshCards?: (ids?: Set<string>) => void;
  preview = false;
  personalParent(id?: string | null) {
    if (id) id = this.owner(id)?.root.id ?? id;
    if (this.referee) return id;
    let p = this.pages.get(id ?? "");
    while (p && this.editable(p)) {
      if (isType(p.typeId, "core.pc"))
        return (p as Page & { right?: string }).right === "owner" ? id : null;
      p = this.pages.get(p.parentId ?? "");
    }
    return null;
  }
  editable(p: Page): boolean {
    if (this.preview || p.boardOnly || definition(p).packageOnly) return false;
    if (embedded(p)) {
      const owner = this.owner(p.id);
      return (
        !!owner &&
        owner.instance === p &&
        (owner.board ? this.referee : this.editable(owner.root))
      );
    }
    return (
      !this.remote ||
      this.remote.gm ||
      (!("right" in p) && p.createdBy === this.user) ||
      ["edit", "owner"].includes((p as Page & { right: string }).right)
    );
  }
  get referee() {
    return !this.remote || this.remote.gm;
  }
  campaignSnapshot(root: string) {
    const pages = descendants([...this.pages.values()], root);
    const ids = new Set(pages.map((p) => p.id)),
      boardIds = new Set(pages.map((p) => p.boardId));
    const data = {
      schema: {
        fields: this.schema.fields,
        templates: this.schema.templates.filter((t) =>
          pages.some(
            (p) =>
              p.typeId === t.id ||
              p.database?.defaultType === t.id ||
              p.id === t.notesId,
          ),
        ),
      },
      pages,
      documents: [...this.docs].filter(([id]) => ids.has(id)),
      boards: [...this.boards].filter(([id]) => boardIds.has(id)),
      disabled: this.layout.disabled?.[root] ?? [],
    };
    const refs = new Set(
      JSON.stringify(data).match(/asset:[a-f0-9-]{36}/gi) ?? [],
    );
    return { ...data, assets: [...assets].filter(([id]) => refs.has(id)) };
  }

  schema: Schema = { fields: [], templates: [] };
  field(key: string) {
    return [...builtins, ...this.schema.fields].find((f) => f.id === key);
  }
  saveSchema() {
    this.pending.push(["definitions", "catalog", structuredClone(this.schema)]);
  }
  db!: IDBDatabase;
  user: string = uid();
  pages = new DocumentMap<Page>();
  docs = new DocumentMap<Doc>();
  boards = new Map<string, BoardData>();
  layout: Layout = {
    active: "",
    tabs: [],
    closed: [],
    views: {},
    collapsed: false,
    light: false,
  };
  private dirty = new Set<string>();
  private written = new Set<string>();
  private pending: Write[] = [];
  private revision = 0;
  private writing = false;
  failed = false;
  status = (message: string) => {};
  snapshot() {
    return JSON.stringify({
      version: 2,
      schema: this.schema,
      pages: [...this.pages.values()],
      documents: [...this.docs],
      boards: [...this.boards],
      assets: [...assets],
      layout: this.layout,
    });
  }
  scope?: string;
  get campaigns() {
    return [...this.pages.values()].filter(
      (p) => !p.parentId && p.typeId === "core.campaign",
    );
  }
  get list() {
    const all = [...this.pages.values()];
    if (this.scope === undefined) return all;
    if (this.scope) return descendants(all, this.scope);
    const roots = new Set(this.campaigns.map((p) => p.id));
    return all.filter((p) => {
      while (p.parentId && this.pages.has(p.parentId))
        p = this.pages.get(p.parentId)!;
      return !roots.has(p.id);
    });
  }
  enabled(pkg: string) {
    return !this.layout.disabled?.[this.scope ?? ""]?.includes(pkg);
  }
  get tabletopEnabled() {
    return !this.layout.disabled?.[this.scope ?? ""]?.includes(
      "gummer.tabletop",
    );
  }
  enterCampaign(id: string) {
    this.scope = id;
    const pages = this.list;
    const ids = new Set(pages.map((p) => p.id));
    const l = this.layout;
    const last = l.sessions?.[id] ?? (ids.has(l.active) ? l : undefined);
    const clean = (nav: Navigation): Navigation => ({
      active: nav.active,
      tabs: nav.tabs.filter((k) => ids.has(k)),
      closed: nav.closed.filter((k) => ids.has(k)),
      collapsed: nav.collapsed,
    });
    const nav =
      last && ids.has(last.active)
        ? clean(last)
        : {
            active: id || pages[0].id,
            tabs: [id || pages[0].id],
            closed: [],
            collapsed: false,
          };
    Object.assign(l, nav);
    l.other =
      last?.other && ids.has(last.other.active) ? clean(last.other) : undefined;
    l.tabletop =
      !!this.active.boardId &&
      this.tabletopEnabled &&
      (last?.tabletop ?? l.views[l.active] === "board");
    if (!l.tabs.includes(l.active)) l.tabs.push(l.active);
  }
  get active() {
    return this.pages.get(this.layout.active)!;
  }
  // Each perspective owns its navigation. Pages, board data and page views stay shared.
  changePerspective(tabletop: boolean, compact: boolean, requested?: Page) {
    const l = this.layout;
    if (!!l.tabletop === tabletop) return this.active;
    const last = l.other;
    const restored = this.pages.get(last?.active ?? "");
    const target =
      requested ??
      (tabletop
        ? restored?.boardId
          ? restored
          : this.active?.boardId
            ? this.active
            : this.list.find((p) => p.boardId)
        : (restored ?? this.active ?? this.list[0]));
    l.other = {
      active: l.active,
      tabs: l.tabs,
      closed: l.closed,
      collapsed: l.collapsed,
    };
    l.tabletop = tabletop;
    l.closed = last?.closed ?? [];
    l.collapsed = compact || (last?.collapsed ?? tabletop);
    l.tabs = (last?.tabs ?? []).filter(
      (id) => this.pages.has(id) && (!tabletop || this.pages.get(id)?.boardId),
    );

    if (target) {
      l.active = target.id;
      if (!l.tabs.includes(target.id)) l.tabs.push(target.id);
    }
    return target;
  }
  async open() {
    const req = indexedDB.open("gummer", 2);
    req.onupgradeneeded = () => {
      for (const store of stores)
        if (!req.result.objectStoreNames.contains(store))
          req.result.createObjectStore(store);
    };
    req.onblocked = () => this.status("Close older Gummer tabs");
    this.db = await request(req);
    this.db.onversionchange = () => this.db.close();
    const tx = this.db.transaction([...stores]);
    const read = (s: Store, k: string) => request(tx.objectStore(s).get(k));
    const all = (s: Store) => request(tx.objectStore(s).getAll());
    const [meta, layout, pages, docs, boards, images, legacy, schema] =
      await Promise.all([
        read("settings", "workspace"),
        read("settings", "layout"),
        all("pages"),
        all("documents"),
        all("boards"),
        all("assets"),
        read("boards", "current"),
        read("definitions", "catalog"),
      ]);
    if (!meta) {
      if (
        pages.length ||
        docs.length ||
        boards.length > (legacy === undefined ? 0 : 1)
      )
        throw Error("Incomplete workspace");
      const data =
        legacy === undefined
          ? newBoard(true)
          : parseBoard(JSON.stringify(legacy));
      if (data.id === "current") throw Error("Reserved board ID");
      this.seed(data, legacy === undefined);
      await this.flush();
      if (this.failed) throw Error("Could not migrate workspace");
      return;
    }
    if (schema) {
      this.schema = schema;
      for (const t of schema.templates) install(t);
    }
    this.revision = meta.revision;
    this.user = meta.user;
    for (const p of pages) this.pages.set(p.id, p);
    for (const d of docs) this.docs.set(d.id, d.doc);
    for (const b of boards) if (b?.data?.id) this.boards.set(b.data.id, b.data);
    for (const a of images) {
      assets.set(a.id, a.data);
      reverse.set(a.data, a.id);
      this.written.add(a.id);
    }
    this.layout = layout;
    if (
      !this.active ||
      pages.some(
        (p) =>
          !this.docs.has(p.id) || (p.boardId && !this.boards.has(p.boardId)),
      )
    )
      throw Error("Missing records");
    for (const p of pages as Page[])
      if (definition(p).composition && !p.database?.explicitOnly)
        throw Error(
          "Unsupported database format. Open the character in the previous development build to convert it first.",
        );
    for (const p of pages as Page[])
      if (definition(p).sheet?.document && !p.documentVersion) {
        this.applyType(p, p.typeId, true);
      }
    for (const p of pages as Page[]) {
      if (
        p.database &&
        (p.database.version !== 2 || p.database.members?.length)
      ) {
        upgrade(p.database);
        this.dirty.add(p.id);
      }
    }
    for (const board of this.boards.values()) {
      let changed = false;
      for (const t of board.tokens) if (migrateToken(this, t)) changed = true;
      if (changed) this.setBoard(board);
    }
    if (this.dirty.size || this.pending.length) {
      this.commit();
      await this.flush();
      if (this.failed) throw Error("Migration failed");
    }
  }
  private seed(board: BoardData, sample: boolean) {
    const root = this.create(
      "core.campaign",
      sample ? "The Emberwilds" : "My campaign",
      null,
    );
    const scene = this.create("table.scene", board.name, root.id, board);
    if (sample) {
      const notes = this.create(
        "core.session",
        "Session 01 · The Crossing",
        root.id,
      );
      const party = this.create("core.page", "Party journal", root.id);
      const smith = this.create("core.page", "McGummer", party.id);
      const doc = this.docs.get(scene.id)!;
      doc.content!.pop();
      doc.content!.unshift(
        block(
          "paragraph",
          "An old stone bridge spans the river. Beyond it, a lone wolf guards the road into the Emberwilds.",
        ),
      );
      doc.content!.push(
        block(
          "taskList",
          "",
          {},
          [
            "Find the tracks beneath the eastern arch",
            "Decide who crosses first",
          ].map((t) =>
            block("taskItem", "", { checked: false }, [block("paragraph", t)]),
          ),
        ),
        block("paragraph"),
      );
      this.docs.set(smith.id, {
        type: "doc",
        content: [
          block(
            "paragraph",
            "A craftsman who swore off weapons fifty years ago. He has since given the wording of that vow considerable thought.",
          ),
        ],
      });
      board.tokens[1].target = { objectId: smith.id };
      const cards = this.create("core.database", "Campaign Cards", root.id);
      const role = uid(),
        location = uid(),
        tag = uid();
      this.schema.fields.push(
        {
          id: role,
          name: "Role",
          kind: "select",
          options: ["Player", "NPC", "Creature"],
        },
        { id: location, name: "Location", kind: "relation", options: [] },
        {
          id: tag,
          name: "Tags",
          kind: "tags",
          options: ["Party", "Ally", "Hostile", "Crafter"],
        },
      );
      this.saveSchema();
      for (const [i, t] of board.tokens.entries()) {
        const character =
          i === 1 ? smith : this.create("core.page", t.name, party.id);
        character.cover = t.art;
        character.properties = {
          [role]: ["Player", "Player", "NPC", "Creature"][i],
          [location]: [scene.id],
          [tag]: [["Party"], ["Party", "Crafter"], ["Ally"], ["Hostile"]][i],
        };
        this.applyType(
          character,
          ["core.pc", "core.pc", "core.npc", "core.generic"][i],
        );
        setImage(this, character, "Portrait", t.art);
        t.target = { objectId: character.id };
        if (i === 3) bind(this, t, character, "instance");
      }
      const all = newView("Everyone", party.id);
      all.rules = [{ key: role, op: "filled", value: "" }];
      all.columns = [role, location, tag];
      const gallery = {
        ...all,
        id: uid(),
        name: "Portraits",
        layout: "gallery" as const,
      };
      const players = {
        ...all,
        id: uid(),
        name: "Players",
        rules: [{ key: role, op: "eq", value: "Player" }],
      };
      cards.database!.views = [gallery, all, players];
      this.docs
        .get(root.id)!
        .content!.unshift(
          block("databaseView", "", { objectId: cards.id, viewId: gallery.id }),
        );
      this.layout.closed = [party.id];
      this.layout.tabs = [scene.id, cards.id, notes.id];
    } else {
      this.layout.tabs = [scene.id];
      this.layout.views[scene.id] = "board";
    }
    this.layout.active = scene.id;
    this.layout.views[scene.id] ??= "document";
    this.commit();
  }
  createCampaign(title: string, standard = true) {
    const root = this.create("core.campaign", title, null);
    if (standard) this.addCampaignOutline(root);
    return root;
  }
  // A one-time scaffold. Nothing depends on these names or locations after creation.
  addCampaignOutline(root: Page) {
    if (root.typeId !== "core.campaign") throw Error("Expected a campaign");
    const doc = this.docs.get(root.id)!;
    const body = (doc.content ??= []);
    if (
      body.length === 1 &&
      body[0].type === "paragraph" &&
      !body[0].content?.length
    )
      body.pop();
    body.push(block("heading", "Summary", { level: 2 }), block("paragraph"));
    for (const [title, defaultType] of [
      ["Player Characters", "core.pc"],
      ["Campaign Pages", "core.page"],
      ["Sessions", "core.session"],
    ]) {
      const db = this.create("core.database", title, root.id);
      const view = db.database!.views[0];
      db.database!.defaultType = defaultType;
      if (defaultType === "core.pc") {
        view.layout = "gallery";
        view.columns = [];
      }
      if (defaultType === "core.session") {
        view.sort = "created";
        view.desc = true;
        view.columns = ["created"];
      }
      body.push(
        block("heading", title, { level: 2 }),
        block("databaseView", "", { objectId: db.id, viewId: view.id }),
      );
    }
    body.push(block("paragraph"));
    this.dirty.add(root.id);
  }
  create(
    typeId: string,
    title: string,
    parentId: string | null,
    board?: BoardData,
  ) {
    if (types.get(typeId)?.packageOnly && !this.preview)
      throw Error("Use the package library for protected definitions");
    if (parentId) parentId = this.owner(parentId)?.root.id ?? parentId;
    if (!this.referee) {
      parentId =
        this.personalParent(parentId) ||
        this.personalParent(this.activePC) ||
        null;
      if (
        !parentId ||
        !personalType(typeId) ||
        !this.enabled(types.get(typeId)?.packageId ?? "")
      )
        throw Error("Select an owned character first");
    }
    if (this.scope && !parentId && typeId !== "core.campaign")
      parentId = this.scope;
    const now = Date.now();
    const p: Page = {
      id: uid(),
      title,
      typeId,
      parentId,
      properties: {},
      revision: 0,
      createdBy: this.user,
      updatedBy: this.user,
      createdAt: now,
      updatedAt: now,
    };
    if (typeId === "table.scene") {
      const b = extract(board ?? newBoard());
      b.name = title;
      p.boardId = b.id;
      this.setBoard(b);
    }
    if (typeId === "core.database")
      p.database = {
        views: [newView()],
        version: 2,
        entries: [],
        localFields: [],
        directOnly: true,
      };
    const custom = this.schema.templates.find((t) => t.id === typeId);
    this.pages.set(p.id, p);
    this.docs.set(p.id, custom ? fresh(custom.doc) : template(p));
    if (custom?.sheet?.document) {
      p.documentVersion = 1;
      if (custom.sheet.notes && custom.notesId) {
        const db = this.create("core.database", "Player Notes", p.id);
        db.semanticKey = "standard.playerNotes";
        walk(this.docs.get(p.id)!, (node) => {
          if (
            node.type === "databaseView" &&
            node.attrs?.objectId === custom.notesId
          ) {
            node.attrs!.objectId = db.id;
            node.attrs!.viewId = db.database!.views[0].id;
          }
        });
      }
    }
    this.applyType(p, typeId);
    return p;
  }
  notesFor(p: Page) {
    return this.list.find(
      (q) =>
        q.parentId === p.id &&
        q.database &&
        q.semanticKey === "standard.playerNotes",
    );
  }
  applyType(p: Page, typeId: string, legacy = false) {
    const wasReusable = definition(p).sheet?.reusable;
    const converting =
      !!p.documentVersion &&
      p.typeId !== typeId &&
      types.get(typeId)?.composition;
    const oldFields = new Set(definition(p).sheet?.fields.map((f) => f.id));

    p.typeId = typeId;
    const sheet = definition(p).sheet;
    let changed = false;
    for (const { initial, ...f } of sheet?.document
      ? []
      : (sheet?.fields ?? [])) {
      if (!this.field(f.id)) {
        this.schema.fields.push(structuredClone(f));
        changed = true;
      }
      if (!Object.hasOwn(p.properties, f.id))
        p.properties[f.id] = structuredClone(initial ?? null);
    }
    if (changed) this.saveSchema();
    for (const key of this.schema.templates.find((t) => t.id === typeId)
      ?.fields ?? [])
      p.properties[key] ??= null;
    const newlyPlayer = sheet?.notes && !this.notesFor(p);
    if (newlyPlayer) {
      const db = this.create("core.database", "Player Notes", p.id);
      db.semanticKey = "standard.playerNotes";
      if (
        p.documentVersion &&
        !this.schema.templates.find((t) => t.id === typeId)
      )
        this.docs.get(p.id)!.content!.push(
          block("heading", "Player Notes", { level: 2 }),
          block("databaseView", "", {
            objectId: db.id,
            viewId: db.database!.views[0].id,
          }),
        );
    }
    seedDocument(this, p, sheet?.notes ? this.notesFor(p) : undefined, legacy);
    if (converting) {
      const doc = this.docs.get(p.id)!;
      const fresh = { ...p, documentVersion: undefined, properties: {} };
      const sample = { type: "doc", content: [] } as Doc;
      seedDocument({ docs: new Map([[p.id, sample]]) } as Workspace, fresh);
      for (const name of new Set(
        sheet!.fields
          .filter((f) => !oldFields.has(f.id) && f.section)
          .map((f) => f.section!),
      )) {
        const src = table(sample, name),
          dest = table(doc, name);
        if (!src) continue;
        if (!dest) doc.content!.push(section(sample, name)!.heading, src);
        else
          for (const row of src.content ?? [])
            if (!cell(doc, name, words(row.content![0])))
              dest.content!.push(row);
      }
    }
    if (!p.database)
      definition(p).composition?.initialize(this, p, legacy || !!converting);
    // Existing placements of a newly reusable note need independent snapshots too.
    if (!wasReusable && sheet?.reusable) {
      for (const b of this.boards.values()) {
        let touched = false;
        for (const token of b.tokens)
          if (token.target?.objectId === p.id && !token.instance) {
            bind(this, token, p, "instance");
            touched = true;
          }
        if (touched) this.setBoard(b);
      }
    }
    this.dirty.add(p.id);
  }
  setBoard(b: BoardData) {
    for (const t of b.tokens) {
      migrateToken(this, t);
      syncToken(this, t);
    }
    const data = extract(b);
    this.boards.set(b.id, data);
    this.pending.push([
      "boards",
      b.id,
      { data, updatedBy: this.user, updatedAt: Date.now() },
    ]);
  }
  duplicate(root: Page) {
    if (definition(root).packageOnly)
      throw Error("Package definitions cannot be duplicated");
    const copies = clonePages(descendants(this.list, root.id), this.docs);
    for (const { original, page, doc, remap } of copies) {
      if (page.id === remap(root.id))
        page.title = page.title.slice(0, 55) + " copy";
      remapLinks(this, page, remap);
      page.createdBy = this.user;
      page.createdAt = Date.now();
      page.revision = 0;
      if (original.boardId) {
        const b = structuredClone(this.boards.get(original.boardId)!);
        b.id = page.boardId!;
        b.name = page.title;
        for (const t of b.tokens) {
          t.id = uid();
          if (t.instance) {
            const full = embedded(t.instance);
            if (full) t.instance = snapshot(full, full.doc);
            else t.instance.id = uid();
            remapLinks(this, t.instance, remap);
            for (const k of ["standard.inventory", "standard.equipped"]) {
              const refs = t.instance.properties[k];
              if (Array.isArray(refs) && this.field(k)?.kind !== "relation")
                t.instance.properties[k] = refs.map(remap);
            }
          }
          if (t.target) {
            t.target.objectId = remap(t.target.objectId);
            if (t.target.blockId) t.target.blockId = remap(t.target.blockId);
          }
        }
        this.setBoard(b);
      }
      this.pages.set(page.id, page);
      this.docs.set(page.id, doc);
      this.dirty.add(page.id);
    }
    return copies.find((c) => c.original === root)!.page;
  }
  remove(page: Page) {
    const removed = descendants(this.list, page.id);
    for (const p of removed) {
      this.pages.delete(p.id);
      this.docs.delete(p.id);
      this.dirty.delete(p.id);
      this.pending.push(
        ["pages", p.id],
        ["documents", p.id],
        ["references", p.id],
        ["relations", p.id],
      );
      if (p.boardId) {
        this.boards.delete(p.boardId);
        this.pending.push(["boards", p.boardId]);
      }
    }
    this.refreshCards?.(new Set(removed.map((p) => p.id)));
  }
  commitTogether(pages: Page[]) {
    for (const p of pages) this.dirty.add(p.id);
    this.commit();
  }
  commit(page?: Page) {
    if (page && embedded(page) && this.pages.get(page.id) !== page) return;
    if (page) this.dirty.add(page.id);
    for (const id of this.dirty) {
      const owner = this.owner(id);
      if (owner) {
        owner.instance.revision++;
        if (owner.board) {
          const subject = embedded(owner.token.instance)!;
          owner.token.name = subject.title.slice(0, 60);
          const projected = readSheet(this, subject);
          subject.properties = projected.properties;
          subject.quantities = projected.quantities;
          this.setBoard(owner.board);
        } else this.dirty.add(owner.root.id);
        continue;
      }
      const p = this.pages.get(id)!,
        doc = this.docs.get(id)!;
      if (p.boardId) {
        const board = this.boards.get(p.boardId);
        if (board && board.name !== p.title)
          this.setBoard({ ...board, name: p.title });
      }
      p.revision++;
      p.updatedAt = Date.now();
      p.updatedBy = this.user;
      const links: unknown[] = [];
      walk(doc, (node) => {
        if (node.attrs?.objectId || node.attrs?.boardId)
          links.push({ ...node.attrs });
      });
      this.pending.push(
        ["pages", id, structuredClone(p)],
        ["documents", id, { id, doc: structuredClone(doc) }],
        ["references", id, links],
        [
          "relations",
          id,
          this.schema.fields
            .filter((f) => f.kind === "relation" && p.properties[f.id])
            .map((f) => ({
              field: f.id,
              quantities: structuredClone(p.quantities?.[f.id]),
              targets: structuredClone(p.properties[f.id]),
            })),
        ],
      );
    }
    if (this.pending.some(([store]) => store === "boards"))
      this.refreshCards?.();
    else if (this.dirty.size) this.refreshCards?.(this.dirty);
    this.dirty.clear();
    if (this.scope !== undefined) {
      const { active, tabs, closed, collapsed, tabletop, other } = this.layout;
      (this.layout.sessions ??= {})[this.scope] = structuredClone({
        active,
        tabs,
        closed,
        collapsed,
        tabletop,
        other,
      });
    }
    if (this.remote) {
      this.remote.save(this.pending.splice(0));
      return;
    }
    this.pending.push(["settings", "layout", structuredClone(this.layout)]);
    this.status("Saving…");
    queueMicrotask(() => void this.flush());
  }
  get unsaved() {
    return !!this.remote?.busy || this.writing || this.pending.length > 0;
  }
  // A single transaction publishes references, assets, records and the revision together.
  async flush() {
    if (this.writing || !this.pending.length || this.failed) return;
    this.writing = true;
    const batch = this.pending.splice(0);
    const fresh = [...assets].filter(([id]) => !this.written.has(id));
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = this.db.transaction([...stores], "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        const settings = tx.objectStore("settings"),
          check = settings.get("workspace");
        check.onsuccess = () => {
          if ((check.result?.revision ?? 0) !== this.revision) {
            tx.abort();
            return;
          }
          for (const [id, data] of fresh)
            tx.objectStore("assets").put({ id, data }, id);
          for (const [store, key, val] of batch) {
            if (val === undefined) tx.objectStore(store).delete(key);
            else tx.objectStore(store).put(val, key);
          }
          settings.put(
            { user: this.user, revision: this.revision + 1 },
            "workspace",
          );
        };
      });
      this.revision++;
      for (const [id] of fresh) this.written.add(id);
      if (!this.pending.length) this.status("Saved locally");
    } catch {
      this.failed = true;
      this.pending.unshift(...batch);
      this.status("Save stopped · retry");
    } finally {
      this.writing = false;
    }
    if (!this.failed) await this.flush();
  }
}
