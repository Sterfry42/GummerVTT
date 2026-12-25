import { modal, dialog } from "./tabletop";
import art from "./mcgummer.svg?raw";
import "./companion.css";

export function companion(call: HTMLElement) {
  const pet = document.createElement("button");
  pet.id = "dorc";
  pet.innerHTML =
    art +
    '<svg class="forge" viewBox="0 0 96 100" aria-hidden="true" stroke="#35221a" stroke-width="4" stroke-linejoin="round"><path fill="#915535" d="M33 71h38l5 24H26Z"/><path fill="#607187" d="M5 45H87V56H67Q57 63 78 74H26Q49 57 29 57Q12 57 5 45Z"/><g class="hammer"><path stroke="#8f4f2d" stroke-width="8" d="M15 26h46"/><path fill="#adbac7" d="M48 9h22v32H48Z"/></g></svg><span role="status"></span>';
  pet.title =
    "Pet McGummer · Drag to move · Double-click to nap · Right-click for help and activities";
  pet.setAttribute("aria-label", "Pet McGummer");
  pet.hidden = true;
  document.body.append(pet);
  const speech = pet.querySelector("span")!;
  let x = -120,
    y = 0,
    timer = 0,
    exit = false,
    count = 0;
  let journey = 0,
    nextForge = 0,
    activity = localStorage.getItem("gummer.activity") ?? "Normal";
  const clang = new Audio();
  clang.volume = 0.2;
  pet.querySelector(".hammer")!.addEventListener("animationiteration", () => {
    if (clang.src && pet.className === "working" && !document.hidden) {
      clang.currentTime = 0;
      void clang.play().catch(() => {});
    }
  });
  const menu = document.createElement("div");
  menu.popover = "auto";
  menu.id = "dorcMenu";
  document.body.append(menu);
  const playing = () =>
    document.querySelector("#workspace")?.classList.contains("playing");
  const free = () =>
    !pet.hidden &&
    !exit &&
    !drag &&
    !menu.matches(":popover-open") &&
    !document.hidden &&
    activity !== "Quiet" &&
    !pet.className &&
    !document.querySelector("dialog[open]");
  function wander() {
    walk(limit(x < innerWidth / 2 ? innerWidth * 0.72 : innerWidth * 0.2));
  }
  function investigate(panel: HTMLElement) {
    const rect = panel.getBoundingClientRect();
    if (!rect.width) return wander();
    const left = rect.left > innerWidth / 2;
    walk(
      limit(left ? rect.left - pet.offsetWidth : rect.right),
      Math.max(
        0,
        Math.min(
          innerHeight - pet.offsetHeight - 50,
          innerHeight - rect.bottom + 20,
        ),
      ),
      "Hmm…",
    );
  }
  function idle() {
    if (!free()) {
      if (!pet.className) mood("");
      return;
    }
    const chance = Math.random();
    if (chance < 0.18) mood("nap", "Z z z", 60000);
    else if (chance < 0.33 && Date.now() > nextForge) {
      nextForge = Date.now() + 240000;
      mood("working", "", 12500);
    } else if (chance < 0.57) mood("reading", playing() ? "🎲" : "📖", 8000);
    else {
      const panels = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".sheet,.entityDrawer:not([hidden]),#sidebar,.pageDock:not([hidden])",
        ),
      ).filter((p) => p.offsetWidth);
      if (panels.length && chance < 0.89)
        investigate(panels[Math.floor(Math.random() * panels.length)]);
      else wander();
    }
  }
  window.addEventListener("workspace-panel", (e) => {
    if (free() && Math.random() < 0.25)
      requestAnimationFrame(() => {
        if (free()) investigate((e as CustomEvent).detail);
      });
  });
  window.addEventListener("workspace-mode", () => {
    if (free() && Math.random() < 0.2) mood("greeting", "Here we go!", 1600);
  });
  window.addEventListener("workspace-roll", (e) => {
    const r = (e as CustomEvent).detail;
    if (free() && /^1d20(?!\d)/.test(r.label) && Math.random() < 0.25) {
      if (r.values[0] === 20) mood("greeting", "Huzzah!", 2000);
      if (r.values[0] === 1) mood("held", "Oof.", 1800);
    }
  });

  let drag:
    | {
        x: number;
        y: number;
        left: number;
        bottom: number;
        id: number;
        moved: boolean;
      }
    | undefined;
  const limit = (n: number) =>
    Math.max(0, Math.min(innerWidth - pet.offsetWidth, n));
  function place() {
    pet.style.left = x + "px";
    pet.style.bottom = y + "px";
  }
  function mood(name: string, text = "", duration = 0) {
    clearTimeout(timer);
    if (name !== "working") clang.pause();
    pet.className = name;
    speech.textContent = text;
    if (duration) timer = window.setTimeout(() => mood(""), duration);
    else if (!name && activity !== "Quiet")
      timer = window.setTimeout(
        idle,
        (activity === "Lively" ? 15000 : 45000) * (1 + Math.random()),
      );
  }
  function walk(to: number, bottom = y, greeting = "Hullo!") {
    const startY = y;
    pet.classList.remove("nap");
    pet.dataset.facing = to < x ? "left" : "right";
    const id = ++journey,
      from = x,
      start = performance.now();
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : Math.hypot(to - x, bottom - y) * 5;
    mood("walking");
    function frame(now: number) {
      if (id !== journey || pet.className !== "walking") return;
      const progress = duration
        ? Math.max(0, Math.min(1, (now - start) / duration))
        : 1;
      x = from + (to - from) * progress;
      y = startY + (bottom - startY) * progress;
      place();
      if (progress < 1) requestAnimationFrame(frame);
      else if (exit) {
        pet.hidden = true;
        mood("away");
      } else mood("greeting", greeting, 1500);
    }
    requestAnimationFrame(frame);
  }
  call.onclick = () => {
    if (drag) return;
    exit = !pet.hidden && !exit;
    call.setAttribute("aria-pressed", String(!exit));
    call.title = exit ? "Call McGummer" : "Send McGummer home";
    call.setAttribute("aria-label", call.title);
    localStorage.setItem("gummer.pet", exit ? "hidden" : "visible");
    menu.hidePopover();
    pet.hidden = false;
    place();
    if (exit) {
      walk(x < innerWidth / 2 ? -155 : innerWidth + 60);
    } else walk(limit(innerWidth * 0.29 - 45));
  };
  pet.onpointerdown = (e) => {
    if (exit || drag || e.button !== 0) return;
    e.preventDefault();
    pet.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      left: x,
      bottom: y,
      id: e.pointerId,
      moved: false,
    };
    journey++;
    clearTimeout(timer);
  };
  pet.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) mood("held", "Oi!");
    drag.moved = true;
    x = limit(drag.left + dx);
    y = Math.max(0, Math.min(innerHeight - pet.offsetHeight, drag.bottom - dy));
    place();
  };
  function release(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const moved = drag.moved;
    drag = undefined;
    if (moved) {
      mood("greeting", "Ta.", 900);
      return;
    }
    if (e.type === "pointerup") interact();
    else mood("");
  }
  pet.onpointerup = pet.onpointercancel = release;
  function pat() {
    if (exit) return;
    count++;
    mood("loved", count % 5 === 0 ? "Again?" : "♥", 1250);
  }
  pet.onclick = (e) => {
    if (e.detail === 0) interact();
  };
  function interact() {
    if (exit) return;
    if (pet.className === "working") {
      nextForge = Date.now() + 240000;
      mood("held", "Nearly done!", 1300);
      clearTimeout(timer);
      timer = window.setTimeout(wander, 1300);
    } else if (pet.className === "nap") mood("greeting", "Eh?", 1100);
    else pat();
  }
  function option(label: string, run: () => void) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      menu.hidePopover();
      run();
    };
    menu.append(b);
  }
  function help(title: string, body: string) {
    modal(title, "<p>" + body + "</p>");
  }
  pet.oncontextmenu = (e) => {
    e.preventDefault();
    if (exit || drag) return;
    mood("");
    menu.innerHTML = "<strong>McGummer</strong>";
    option("Help me with this", () => {
      const controls =
        document.querySelector<HTMLButtonElement>("#content #help");
      if (playing() && controls) controls.click();
      else
        help(
          "Notebook",
          document.querySelector(".collection")
            ? "Search rows to filter this database. Open a title to read its page."
            : "Type / in an editable paragraph for blocks, or @ to link a page. Use the pin to keep a section beside your scene.",
        );
    });
    option("Show me a tip", () =>
      mood("greeting", playing() ? "F flips a token!" : "Try Ctrl + P!", 3500),
    );
    option("Gummer guide", () =>
      help(
        "Gummer guide",
        "Search by title with Ctrl or Cmd + P. Type > for commands, or enter d20 to roll. Browse Libraries in either mode. Open Panels on the board to pin tools. Drag me to move me, click to pet or interrupt me, and double-click for a nap.",
      ),
    );
    option("Pet McGummer", pat);
    option("Go somewhere else", wander);
    option("Dismiss dialogue", () => mood(""));
    option(activity === "Quiet" ? "Resume activities" : "Quiet down", () =>
      setActivity(activity === "Quiet" ? "Normal" : "Quiet"),
    );
    option("McGummer settings", () => {
      modal(
        "McGummer settings",
        '<label>Activity<select id="petActivity"><option>Quiet</option><option>Normal</option><option>Lively</option></select></label><label>Anvil sound for this session<input id="anvilSound" type="file" accept="audio/*"></label><label>Mute anvil<input id="muteAnvil" type="checkbox"></label><button class="accent">Save</button>',
        () => {
          const file =
            document.querySelector<HTMLInputElement>("#anvilSound")!.files?.[0];
          if (file) {
            if (clang.src) URL.revokeObjectURL(clang.src);
            clang.src = URL.createObjectURL(file);
          }
          clang.muted = mute.checked;
          setActivity(select.value);
          dialog.close();
        },
      );
      const select = document.querySelector<HTMLSelectElement>("#petActivity")!;
      const mute = document.querySelector<HTMLInputElement>("#muteAnvil")!;
      mute.checked = clang.muted;
      select.value = activity;
    });
    option("Hide McGummer", () => call.click());
    menu.showPopover();
    menu.style.left =
      Math.max(0, Math.min(x, innerWidth - menu.offsetWidth - 6)) + "px";
    menu.style.top =
      Math.max(
        0,
        Math.min(
          innerHeight - y - pet.offsetHeight,
          innerHeight - menu.offsetHeight - 6,
        ),
      ) + "px";
    menu.querySelector("button")?.focus();
  };
  function setActivity(value: string) {
    activity = value;
    localStorage.setItem("gummer.activity", value);
    mood("");
  }
  if (localStorage.getItem("gummer.pet") === "visible") call.click();
  pet.ondblclick = () => {
    if (!exit) mood("nap", "Z z z");
  };
  window.addEventListener("resize", () => {
    if (pet.hidden || exit) return;
    x = limit(x);
    y = Math.min(y, Math.max(0, innerHeight - pet.offsetHeight));
    place();
  });
}
