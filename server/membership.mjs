import { isDeepStrictEqual as equal } from "node:util";
import {
  abilityDocument,
  abilityDefinitions,
  validAbility,
  grantCollection,
  supportsAbilities,
} from "../src/packages/abilities.ts";
import { isType } from "../src/packages/policy.ts";
import { components, definitions, prefix } from "../src/packages/components.ts";

const kinds = new Set([
  "text",
  "number",
  "check",
  "date",
  "select",
  "tags",
  "relation",
]);
function requireValid(ok) {
  if (!ok) throw Error("Invalid or unauthorized database entry");
}
const plain = (x) => x && typeof x === "object" && !Array.isArray(x);
export function validateDatabase(page, old, visible, manage, disabled) {
  if (page.collections !== undefined) requireValid(plain(page.collections));
  const named = page.collections ?? {};
  const previous = old?.collections ?? {};
  if (!manage)
    for (const key of Object.keys(previous))
      requireValid(Object.hasOwn(named, key));
  validateOne(
    page,
    page.database,
    old?.database,
    true,
    visible,
    manage,
    disabled,
  );
  for (const [key, db] of Object.entries(named)) {
    requireValid(
      /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(key) &&
        plain(db) &&
        db.explicitOnly === true &&
        db.version === 2 &&
        Array.isArray(db.views) &&
        db.views.length > 0 &&
        (key === "grants") === (db.defaultType === "five.ability") &&
        !(key === "grants" && page.database?.defaultType === "five.ability"),
    );
    validateOne(
      page,
      db,
      Object.hasOwn(previous, key) ? previous[key] : undefined,
      false,
      visible,
      manage,
      disabled,
    );
  }
}
function validateOne(page, db, prior, primary, visible, manage, disabled) {
  if (!db) {
    requireValid(!prior || manage);
    return;
  }
  requireValid([undefined, "link", "instance"].includes(db.defaultKind));
  if (!manage && prior)
    requireValid(
      equal(db.localFields, prior.localFields) &&
        equal(db.views, prior.views) &&
        db.defaultType === prior.defaultType &&
        db.directOnly === prior.directOnly &&
        db.explicitOnly === prior.explicitOnly,
    );
  if (primary && page.typeId === "five.pc") {
    requireValid(db.explicitOnly === true && db.version === 2);
    for (const core of components().localFields) {
      const f = db.localFields?.find((x) => x.id === core.id);
      requireValid(
        f &&
          [
            "kind",
            "fallback",
            "appliesTo",
            "reserved",
            "min",
            "step",
            "max",
          ].every((key) => f[key] === core[key]),
      );
    }
  }
  requireValid(
    (db.members === undefined ||
      (Array.isArray(db.members) && !db.members.length)) &&
      (db.version === undefined || db.version === 2) &&
      (db.explicitOnly === undefined || typeof db.explicitOnly === "boolean"),
  );
  requireValid(!prior?.version || db.version === prior.version);
  requireValid(
    db.excluded === undefined ||
      (Array.isArray(db.excluded) &&
        db.excluded.every((x) => typeof x === "string")),
  );
  requireValid(
    db.views.every(
      (v) =>
        typeof v.sort === "string" &&
        typeof v.scope === "string" &&
        v.columns.every((x) => typeof x === "string") &&
        v.rules.every(
          (r) => typeof r.op === "string" && typeof r.value === "string",
        ),
    ),
  );
  requireValid(
    Array.isArray(db.entries ?? []) &&
      Array.isArray(db.localFields ?? []) &&
      Array.isArray(db.excluded ?? []),
  );
  const schema = new Map();
  for (const f of db.localFields ?? []) {
    requireValid(
      typeof f.id === "string" &&
        /^local\.[a-z0-9_-]{1,100}$/i.test(f.id) &&
        !schema.has(f.id) &&
        typeof f.name === "string" &&
        kinds.has(f.kind) &&
        Array.isArray(f.options) &&
        f.options.every((s) => typeof s === "string"),
    );
    requireValid(f.appliesTo === undefined || typeof f.appliesTo === "string");
    requireValid(
      f.fallback === undefined ||
        (f.kind === "number" && Number.isFinite(f.fallback)) ||
        (f.kind === "check" && typeof f.fallback === "boolean"),
    );
    schema.set(f.id, f);
  }
  const grants = db === grantCollection(page);
  if (grants)
    requireValid(
      supportsAbilities(page) &&
        db.explicitOnly === true &&
        db.defaultKind === "instance",
    );
  const ids = new Set(),
    previous = new Map(prior?.entries?.map((e) => [e.id, e]));
  for (const e of db.entries ?? []) {
    requireValid(
      typeof e.id === "string" &&
        /^[a-z0-9_-]{1,110}$/i.test(e.id) &&
        !ids.has(e.id) &&
        plain(e.values) &&
        typeof e.source === "string" &&
        e.source !== page.id,
    );
    ids.add(e.id);
    const before = previous.get(e.id);
    requireValid(
      !e.implicit || (!db.explicitOnly && e.id === "auto-" + e.source),
    );
    if (grants)
      requireValid(
        e.instance &&
          validAbility(e.instance) &&
          equal(
            e.instance.doc,
            abilityDocument(
              abilityDefinitions.get(e.instance.semanticKey).description,
            ),
          ) &&
          "pkg:five.revised:" + e.instance.semanticKey === e.instance.origin &&
          (!before?.instance ||
            before.instance.semanticKey === e.instance.semanticKey),
      );
    if (e.instance) {
      requireValid(
        !isType(e.instance.typeId, "core.rule") &&
          (!isType(e.instance.typeId, "core.ability") || grants),
      );
      requireValid(
        !e.implicit &&
          e.instance.id === e.source &&
          plain(e.instance.properties) &&
          plain(e.instance.doc) &&
          !e.instance.boardId &&
          !e.instance.boardOnly &&
          e.instance.parentId === null,
      );
      validateDatabase(e.instance, before?.instance, visible, manage, disabled);
    }
    const valid = e.instance
      ? true
      : e.source.startsWith(prefix)
        ? !disabled.includes("five.revised") &&
          definitions.has(e.source.slice(prefix.length))
        : visible(e.source);
    if (!valid)
      requireValid(
        equal(e, before) ||
          (e.source.startsWith("missing:") && e.source === before?.source),
      );
    if (e.unresolved) requireValid(e.unresolved === before?.unresolved);
    for (const [key, v] of Object.entries(e.values)) {
      const f = schema.get(key);
      requireValid(f);
      if (v == null) continue;
      if (f.kind === "number") {
        requireValid(Number.isFinite(v));
        requireValid(
          (f.min === undefined || v >= f.min) &&
            (f.max === undefined || v <= f.max) &&
            (f.step !== 1 || Number.isSafeInteger(v)),
        );
      } else if (f.kind === "check") requireValid(typeof v === "boolean");
      else if (f.kind === "relation" || f.kind === "tags")
        requireValid(
          Array.isArray(v) &&
            v.every(
              (x) =>
                typeof x === "string" &&
                (f.kind === "tags"
                  ? f.options.includes(x)
                  : visible(x) || before?.values[key]?.includes(x)),
            ),
        );
      else {
        requireValid(typeof v === "string");
        if (f.kind === "select" && v) requireValid(f.options.includes(v));
        if (f.kind === "date" && v)
          requireValid(
            /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)),
          );
      }
    }
  }
}
