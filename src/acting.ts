import type { Token } from "./model.ts";
import type { Combat } from "./events.ts";
import type { PlayAction } from "./actions.ts";

// One ephemeral resolver per mounted scene. Selection never enters the
// resolver. Token identities can outlive a projection or an undo operation.
export class Acting {
  private turn = "";
  private manual?: { id: string; page?: string; instance?: string };
  resolve(
    event: Combat | undefined,
    tokens: Token[],
    eligible: (t: Token) => boolean,
  ) {
    const turn = event?.current
      ? JSON.stringify([event.id, event.round, event.current])
      : "";
    if (this.turn !== turn) {
      this.turn = turn;
      this.manual = undefined;
    }
    if (this.manual) {
      const t = tokens.find((t) => t.id === this.manual?.id);
      if (
        t &&
        t.target?.objectId === this.manual.page &&
        t.instance?.id === this.manual.instance &&
        eligible(t)
      )
        return t;
      this.manual = undefined;
    }
    if (event?.phase !== "running") return;
    const current = tokens.find((t) => t.id === event.current);
    if (
      current &&
      !(current as Token & { playerControlled?: boolean }).playerControlled &&
      eligible(current)
    )
      return current;
  }
  override() {
    return this.manual?.id;
  }
  toggle(token: Token) {
    this.manual =
      this.manual?.id === token.id
        ? undefined
        : {
            id: token.id,
            page: token.target?.objectId,
            instance: token.instance?.id,
          };
  }
}

export function recipients(
  type: PlayAction["target"],
  actor: Token | undefined,
  selection: Token[],
  subject?: Token,
  explicit?: Token[],
) {
  if (type === "self") return actor ? [actor] : [];
  if (type === "none" || type === "area") return [];
  const candidates =
    explicit ??
    (subject && subject.id !== actor?.id
      ? [subject]
      : selection.filter((t) => t.id !== actor?.id));
  return type === "multiple" || candidates.length === 1 ? candidates : [];
}

export function matchesIntent(
  a: PlayAction,
  intent?: PlayAction["intent"],
  entryId?: string,
) {
  return (
    (!intent || a.intent === intent) && (!entryId || a.entryId === entryId)
  );
}
