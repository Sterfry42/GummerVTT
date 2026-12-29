import {
  createElement,
  UserRound,
  PawPrint,
  Skull,
  Bot,
  Flame,
  Leaf,
  Ghost,
  Shield,
  Feather,
  FileText,
  Map as MapIcon,
  Package,
} from "lucide";
import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import type { Token } from "./model";
import type { Player } from "./players";
import { isType } from "./packages/policy";
import { localArt } from "./localArt";
import { portrait } from "./sections";
import { url } from "./view";
import "./identity.css";
export function followIdentity(page: Page, id?: string) {
  window.dispatchEvent(
    new CustomEvent("follow-reference", { detail: { page, id } }),
  );
}
export function face(
  w: Workspace,
  {
    page,
    token,
    player,
    action,
    title,
  }: {
    page?: Page;
    token?: Token;
    player?: Player;
    action?: () => void;
    title?: string;
  },
) {
  page ??= w.pages.get(token?.instance?.id ?? token?.target?.objectId ?? "");
  const name =
    token?.name ||
    page?.title ||
    player?.display ||
    player?.name ||
    title ||
    "Character";
  const el = document.createElement(action ? "button" : "span");
  el.className = "identityFace";
  el.title = title || name;
  if (el instanceof HTMLButtonElement) {
    el.type = "button";
    el.ariaLabel = el.title;
    el.onclick = action!;
  }
  el.style.setProperty(
    "--ring",
    token?.color || player?.color || "var(--line)",
  );
  const art =
    (page && w.docs.has(page.id) && portrait(w, page)) ||
    localArt(page?.semanticKey) ||
    token?.art ||
    page?.cover;
  function fallback() {
    if (!page && !token && player?.avatar) {
      el.textContent = player.avatar;
      return;
    }
    const kind = [
      name,
      page?.typeId,
      page?.properties["five.type"],
      page?.properties["five.creature"],
      page?.properties["standard.type"],
      token?.properties?.type,
    ].join(" ");
    const icon =
      page && !token && isType(page.typeId, "core.item")
        ? Package
        : page?.boardId && !token
          ? MapIcon
          : /beast|wolf|bear|cat\b/i.test(kind)
            ? PawPrint
            : /undead|skeleton|zombie/i.test(kind)
              ? Skull
              : /construct|golem/i.test(kind)
                ? Bot
                : /dragon|fiend|elemental/i.test(kind)
                  ? Flame
                  : /plant|treant/i.test(kind)
                    ? Leaf
                    : /ghost|spirit|aberration/i.test(kind)
                      ? Ghost
                      : /bird|eagle|celestial/i.test(kind)
                        ? Feather
                        : /monster|creature/i.test(kind)
                          ? Shield
                          : page &&
                              !token &&
                              !["core.pc", "core.npc", "core.generic"].some(
                                (id) => isType(page!.typeId, id),
                              )
                            ? FileText
                            : UserRound;
    el.replaceChildren(createElement(icon));
  }
  if (art) {
    const img = document.createElement("img");
    img.alt = "";
    img.onerror = fallback;
    img.src = url(art);
    el.append(img);
  } else fallback();
  return el;
}
