import { entry, lookup } from "./library";
import { sheetFor } from "./entities";
import { artwork } from "./sections";
import type { Workspace } from "./storage";
import type { Page } from "./packages/registry";
import type { Point } from "./model";
import type { Table } from "./view";
import { notify } from "./tabletop";
import { suspendForBoard } from "./boardWorkflow";
import { face } from "./identity";
import { localArt } from "./localArt";
export function placeable(w: Workspace, type: string) {
  return (
    w.referee &&
    !w.preview &&
    w.tabletopEnabled &&
    !!sheetFor(w, type)?.placeable
  );
}
export function beginPlacement(key: string) {
  window.dispatchEvent(new Event("action-board"));
  const shell = document.querySelector("#content.full .tabletop");
  if (!shell) {
    notify("Create a scene first.");
    return;
  }
  shell.dispatchEvent(new CustomEvent("place-entity", { detail: key }));
}
export function placements(
  w: Workspace,
  shell: HTMLElement,
  table: Table,
  add: (p: Page, pt: Point) => void,
) {
  function source(key: string) {
    const ref = entry(w, key);
    const page =
      w.pages.get(key) ??
      (ref?.source
        ? w.list.find(
            (p) => p.semanticKey === ref.source && p.typeId === ref.typeId,
          )
        : undefined);
    return { ref, page };
  }
  function drop(key: string, point: Point) {
    let { ref, page } = source(key);
    if (!placeable(w, page?.typeId ?? ref?.typeId ?? "")) return false;
    if (!page && ref?.copy) {
      page = ref.copy(w);
      w.commit(page);
      window.dispatchEvent(new Event("page-tree"));
    }
    if (!page) return false;
    add(page, point);
    return true;
  }
  function begin(key: string) {
    const { ref, page } = source(key);
    if (!placeable(w, page?.typeId ?? ref?.typeId ?? "")) return;
    const name = page?.title ?? ref!.title;
    table.stopAim();
    table.cancel();
    const restore = suspendForBoard();
    const strip = document.createElement("div");
    strip.className = "aimStrip panel";
    strip.append("Place " + name);
    const repeat = document.createElement("input");
    repeat.type = "checkbox";
    const label = document.createElement("label");
    label.append(repeat, " Repeat (Shift)");
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.onclick = () => table.stopAim();
    const center = document.createElement("button");
    center.textContent = "Place at center";
    center.onclick = () => table.aim?.click(table.center, undefined, false);
    strip.append(label, center, cancel);
    shell.querySelector(".playfield")!.append(strip);
    table.aim = {
      hint: "Click to place · Shift repeats",
      cancel: () => {
        strip.remove();
        restore();
      },
      preview: {
        id: "",
        name,
        size: page?.tokenStyle?.size ?? 1,
        color: page?.tokenStyle?.color ?? "#85efcd",
        x: 0,
        y: 0,
        art: page
          ? artwork(w, page) || localArt(page.semanticKey, true)
          : localArt(ref?.source, true),
      },
      click: (point, _t, again) => {
        if (!drop(key, point) || (!again && !repeat.checked)) table.stopAim();
      },
    };
    table.pointer = table.center;
    table.invalidate();
    shell.focus();
  }
  shell.addEventListener("place-entity", (e) =>
    begin((e as CustomEvent).detail),
  );
  function choose(point?: Point) {
    const d = document.createElement("dialog");
    d.className = "playPicker";
    document.body.append(d);
    d.onclose = () => d.remove();
    d.ariaLabel = "Place on board";
    const input = document.createElement("input");
    input.type = "search";
    input.ariaLabel = "Find a character or creature";
    input.placeholder = "Find a character or creature…";
    const list = document.createElement("div");
    list.className = "playList";
    const header = document.createElement("header");
    const title = document.createElement("b");
    title.textContent = point ? "Place here" : "Place on board";
    const close = document.createElement("button");
    close.textContent = "×";
    close.ariaLabel = "Close";
    close.onclick = () => d.close();
    header.append(title, close);
    d.append(header, input, list);
    const draw = () => {
      list.replaceChildren();
      const q = input.value.trim().toLowerCase();
      const entries = [
        ...w.list.filter((p) => p.title.toLowerCase().includes(q)),
        ...lookup(w, q, "", 100),
      ].filter((e) => placeable(w, e.typeId));
      for (const e of entries.slice(0, 50)) {
        const b = document.createElement("button");
        b.append(face(w, { page: w.pages.get(e.id), title: e.title }), e.title);
        b.onclick = () => {
          d.close();
          if (point) drop(e.id, point);
          else begin(e.id);
        };
        list.append(b);
      }
      if (!list.childElementCount)
        list.textContent = "Search the library or add a placeable entity.";
    };
    input.oninput = draw;
    input.onkeydown = (e) => {
      if (e.key === "Enter") list.querySelector("button")?.click();
    };
    draw();
    d.showModal();
    input.focus();
  }
  return { drop, choose };
}
