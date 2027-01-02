import {
  createIcons,
  Settings,
  Plus,
  Map as MapIcon,
  ArrowRight,
  Palette,
} from "lucide";
import { $, dialog, input, modal } from "./tabletop";
import { descendants, packages, type Page } from "./packages/registry";
import type { Workspace } from "./storage";
import { url } from "./view";

import { preferences } from "./preferences";
import { prefs, saveProfile } from "./players";
export const themes = [
  ["studio", "Studio", "#272727", "#4e4e4e", "#90d7ff"],
  ["tavern", "Tavern", "#30201c", "#211817", "#ed482d"],
  ["dark", "Dark", "#14161b", "#1b1e24", "#85efcd"],
  ["ocean", "Midnight blue", "#101c31", "#172a46", "#8bcafa"],
  ["light", "Light", "#ecf0f3", "#ffffff", "#006451"],
  ["christmas", "Christmas", "#38191f", "#102e24", "#ffdc9b"],
];
export function appearance(w: Workspace) {
  const id = w.layout.theme ?? (w.layout.light ? "light" : "studio");
  document.body.dataset.theme = id;
  document.body.classList.toggle("light", id === "light");
  return id;
}
function themeChoices(host: HTMLElement, w: Workspace) {
  const selected = appearance(w);
  for (const [id, name, side, paper, accent] of themes) {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<i style="background:linear-gradient(110deg,${side} 35%,${paper} 35% 75%,${accent} 75%)"></i>${name}`;
    b.setAttribute("aria-pressed", String(id === selected));
    b.onclick = () => {
      localStorage.setItem("gummer.theme", id);
      saveProfile({ ...prefs, theme: id });
      w.layout.theme = id;
      w.layout.light = id === "light";
      w.commit();
      host.replaceChildren();
      themeChoices(host, w);
      host.querySelector<HTMLButtonElement>("[aria-pressed=true]")?.focus();
    };
    host.append(b);
  }
}
export function chooseTheme(w: Workspace) {
  modal(
    "Appearance",
    '<div class="themes" id="chooseTheme"></div><button type="button" id="personalize">Player &amp; dice</button>',
  );
  themeChoices($("chooseTheme"), w);
  $("personalize").onclick = preferences;
}
export function landing(w: Workspace, enter: (id: string) => void) {
  const home = $("home");
  w.scope = undefined;
  $("workspace").hidden = true;
  home.hidden = false;
  document.title = "Campaigns · Gummer";
  home.innerHTML = `<div class="homeBar"><div class="brand"></div><div class="spacer"></div><button id="homeSave" hidden class="danger">Save stopped · options</button><small>Stored in this browser</small></div>
 <div class="shelf"><div class="shelfHead"><h1>Campaigns</h1><button class="accent" id="newCampaign"><i data-lucide="plus"></i>New campaign</button></div>
 <div id="campaignList"></div>
 <div class="appearance"><i data-lucide="palette"></i> Appearance</div><div id="palettes" class="themes"></div></div>`;
  home.querySelector(".brand")!.innerHTML = $("brand").innerHTML;
  $("homeSave").hidden = !w.failed;
  $("homeSave").onclick = () => $("saved").click();
  themeChoices($("palettes"), w);
  const all = w.list;
  const groups = w.campaigns.map((p) => ({
    root: p as Page | undefined,
    pages: descendants(all, p.id),
  }));
  const owned = new Set(groups.flatMap((g) => g.pages));
  const loose = all.filter((p) => !owned.has(p));
  if (loose.length) groups.push({ root: undefined, pages: loose });
  function configure(p?: Page) {
    modal(
      p ? "Campaign settings" : "New campaign",
      `
    <input id="campaignName" required maxlength="60" placeholder="Campaign name" aria-label="Campaign name">
    ${p ? "" : '<label>Start with<select id="starter"><option value="standard">Standard campaign</option><option value="blank">Blank campaign</option></select></label><small id="starterHint">Summary, Player Characters, Campaign Pages and Sessions</small>'}
    <strong>Packages</strong><div id="packageList"></div>
    <small>Standard provides pages, characters and items. Turning off Tabletop keeps scene data and hides the map tools.</small>
    <button class="accent">${p ? "Save changes" : "Create campaign"}</button>`,
      () => {
        const name = input("campaignName").value.trim();
        if (!name) return;
        const root =
          p ?? w.createCampaign(name, input("starter").value === "standard");
        root.title = name;
        const disabled = [
          ...document.querySelectorAll<HTMLInputElement>(
            "#packageList input:not(:checked)",
          ),
        ].map((el) => el.value);
        (w.layout.disabled ??= {})[root.id] = disabled;
        w.commit(root);
        dialog.close();
        if (p) landing(w, enter);
        else enter(root.id);
      },
    );
    if (!p)
      input("starter").onchange = () => {
        $("starterHint").textContent =
          input("starter").value === "blank"
            ? "An empty campaign page. Add your own structure."
            : "Summary, Player Characters, Campaign Pages and Sessions";
      };
    input("campaignName").value = p?.title ?? "";
    for (const pkg of packages.values()) {
      const row = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = pkg.id;
      check.disabled = pkg.id === "gummer.standard";
      check.checked =
        check.disabled ||
        (p
          ? !w.layout.disabled?.[p.id]?.includes(pkg.id)
          : pkg.id !== "vtm.v5");
      row.append(
        (
          {
            "gummer.standard": "Standard · required",
            "gummer.tabletop": "Tabletop",
            "five.revised": "5e Revised · SRD 5.2",
          } as Record<string, string>
        )[pkg.id] ??
          pkg.name ??
          pkg.id,
        check,
      );
      $("packageList").append(row);
    }
    input("campaignName").focus();
  }
  $("newCampaign").onclick = () => configure();
  for (const { root, pages } of groups.sort(
    (a, b) =>
      Number(b.pages.includes(w.active)) - Number(a.pages.includes(w.active)),
  )) {
    const name = root?.title ?? "Other pages";
    const row = document.createElement("div");
    row.className = "campaignRow";
    const scenes = pages.filter((p) => p.boardId);
    const enabled =
      !w.layout.disabled?.[root?.id ?? ""]?.includes("gummer.tabletop");
    row.innerHTML = `<button class="enter"><span class="landscape"><i data-lucide="map"></i></span><span class="campaignSummary"><strong></strong><small></small></span><i data-lucide="arrow-right"></i></button>`;
    const art =
      root?.cover ||
      scenes.map((p) => w.boards.get(p.boardId!)?.background).find(Boolean);
    if (art) {
      const img = new Image();
      img.alt = "";
      img.src = url(art);
      row.querySelector(".landscape")!.replaceChildren(img);
    }
    row.querySelector("strong")!.textContent = name;
    row.querySelector("small")!.textContent = [
      pages.length + (pages.length === 1 ? " page" : " pages"),
      enabled
        ? scenes.length + " scene" + (scenes.length === 1 ? "" : "s")
        : "Notebook only",
    ].join("  ·  ");
    row.querySelector("button")!.onclick = () => enter(root?.id ?? "");
    if (root) {
      const backup = document.createElement("button");
      backup.textContent = "Export for server";
      backup.onclick = () => {
        const a = document.createElement("a");
        a.download = "campaign.gummer.json";
        a.href = URL.createObjectURL(
          new Blob([JSON.stringify(w.campaignSnapshot(root.id))], {
            type: "application/json",
          }),
        );
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
      row.append(backup);
      const gear = document.createElement("button");
      gear.title = "Campaign settings · " + name;
      gear.setAttribute("aria-label", gear.title);
      gear.innerHTML = '<i data-lucide="settings"></i>';
      gear.onclick = () => configure(root);
      row.append(gear);
    }
    $("campaignList").append(row);
  }
  createIcons({
    root: home,
    icons: { Settings, Plus, Map: MapIcon, ArrowRight, Palette },
  });
}
