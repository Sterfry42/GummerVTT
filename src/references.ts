import { definition, type Page } from "./packages/registry";
import type { Workspace } from "./storage";
import { words } from "./sections";
import { face } from "./identity";
import { reference } from "./commands";
import { workspacePanels } from "./panels";
export function requestCard(page: string, heading?: string, blockId?: string) {
  workspacePanels
    ?.content("notecards")
    ?.dispatchEvent(
      new CustomEvent("add-notecard", { detail: { page, heading, blockId } }),
    );
}
export const headingDrag = "application/x-gummer-heading";
export function referenceDrag(el: HTMLElement, id: string) {
  el.draggable = true;
  el.ondragstart = (e) => e.dataTransfer?.setData(pageDrag, id);
}
export const pageDrag = "application/x-gummer-page";
export function pageSummary(w: Workspace, p: Page) {
  return (
    w.docs
      .get(p.id)
      ?.content?.map(words)
      .filter(Boolean)
      .join(" · ")
      .slice(0, 240) || "No notes yet."
  );
}
let preview: HTMLElement | undefined;
let timer = 0;
export function hidePreview() {
  clearTimeout(timer);
  preview?.remove();
  preview = undefined;
}
export function pageSource(
  el: HTMLElement,
  w: Workspace,
  p: Page,
  blockId?: string,
) {
  el.draggable = true;
  el.ondragstart = (e) => {
    hidePreview();
    if (!e.dataTransfer) return;
    if (w.referencePages && !w.referencePages.has(p.id)) return;
    e.dataTransfer.setData(pageDrag, p.id);
    if (
      blockId &&
      w.docs
        .get(p.id)
        ?.content?.some((n) => n.type === "heading" && n.attrs?.id === blockId)
    )
      e.dataTransfer.setData(headingDrag, blockId);
    e.dataTransfer.setData("text/plain", reference(p));
    e.dataTransfer.effectAllowed = "copy";
  };
  const display = () => {
    hidePreview();
    timer = window.setTimeout(() => {
      if (
        !el.isConnected ||
        (w.referencePages && !w.referencePages.has(p.id)) ||
        !w.list.includes(p) ||
        document.querySelector(":popover-open,dialog[open]")
      )
        return;
      const card = document.createElement("div");
      preview = card;
      card.className = "pagePreview";
      card.role = "tooltip";
      const kind = document.createElement("small"),
        title = document.createElement("strong");
      kind.textContent = definition(p).label;
      title.textContent = p.title;
      card.append(face(w, { page: p }), kind, title, pageSummary(w, p));
      document.body.append(card);
      const r = el.getBoundingClientRect();
      card.style.left =
        Math.max(6, Math.min(r.right + 6, innerWidth - card.offsetWidth - 8)) +
        "px";
      card.style.top =
        Math.max(
          6,
          Math.min(r.bottom + 4, innerHeight - card.offsetHeight - 8),
        ) + "px";
    }, 480);
  };
  el.addEventListener("pointerenter", display);
  el.addEventListener("focus", display);
  for (const event of ["pointerleave", "blur", "pointerdown", "contextmenu"])
    el.addEventListener(event, hidePreview);
}
export function parseReference(w: Workspace, text: string) {
  const m = text.trim().match(/^gummer:\/\/page\/([^#\s]+)(?:#([^\s]+))?$/);
  if (!m) return;
  try {
    const objectId = decodeURIComponent(m[1]);
    if (w.list.some((p) => p.id === objectId))
      return { objectId, blockId: m[2] ? decodeURIComponent(m[2]) : null };
  } catch {}
}
