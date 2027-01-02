import { pick, formats, readImage } from "./tabletop";
import { assetId, type Workspace } from "./storage";
import type { Page } from "./packages/registry";
import { portrait, setImage } from "./sections";
import { url } from "./view";
export type Pictures = { Portrait?: string; Token?: string };
export function savePictures(w: Workspace, p: Page, changes: Pictures) {
  for (const field of ["Portrait", "Token"] as const)
    if (changes[field] !== undefined)
      setImage(w, p, field, assetId(changes[field]));
}
export function pictures(
  w: Workspace,
  p: Page | undefined,
  done: (changes: Pictures) => void,
  draft: Pictures = {},
) {
  if (p && !w.editable(p)) return;
  const d = document.createElement("dialog");
  d.className = "pictureEditor";
  d.ariaLabel = "Character artwork";
  const changes = { ...draft };
  const get = (field: keyof Pictures) =>
    changes[field] ?? (p ? portrait(w, p, field) : "");
  function draw() {
    d.replaceChildren();
    const title = document.createElement("h2");
    title.textContent = "Character artwork";
    d.append(title);
    function button(host: HTMLElement, label: string, action: () => void) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = action;
      host.append(b);
      return b;
    }
    for (const field of ["Portrait", "Token"] as const) {
      const box = document.createElement("section");
      d.append(box);
      const img = document.createElement("img");
      img.alt = field;
      const src = get(field) || get("Portrait");
      if (src) img.src = url(src);
      else img.hidden = true;
      const desc = document.createElement("p");
      desc.textContent =
        field === "Portrait"
          ? "Portrait · Sheet and chat"
          : get("Token")
            ? "Token · Custom board artwork"
            : "Token · Uses portrait by default";
      box.append(img, desc);
      button(box, "Upload " + field.toLowerCase(), () =>
        pick(formats, async (file) => {
          changes[field] = await readImage(file);
          if (d.open) draw();
        }),
      );
      if (get(field))
        button(
          box,
          field === "Token" ? "Use portrait" : "Remove portrait",
          () => {
            changes[field] = "";
            draw();
          },
        );
    }
    const footer = document.createElement("footer");
    d.append(footer);
    button(footer, "Cancel", () => d.close());
    button(footer, "Apply", () => {
      d.close();
      done(changes);
    }).className = "accent";
  }
  document.body.append(d);
  d.onclose = () => d.remove();
  draw();
  d.showModal();
}
export function editArtwork(w: Workspace, p: Page, refresh = () => {}) {
  pictures(w, p, (changes) => {
    if (!w.editable(p) || w.pages.get(p.id) !== p) return;
    savePictures(w, p, changes);
    w.commit(p);
    refresh();
    window.dispatchEvent(new Event("art-change"));
    window.dispatchEvent(new Event("property-update"));
  });
}
