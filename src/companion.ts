import art from "./mcgummer.svg?raw";
import "./companion.css";

export function companion(call: HTMLElement) {
  const pet = document.createElement("button");
  pet.id = "dorc";
  pet.innerHTML = art + '<span role="status"></span>';
  pet.title =
    "Pet McGummer · Drag to move · Double-click to nap · Right-click to walk";
  pet.setAttribute("aria-label", "Pet McGummer");
  pet.hidden = true;
  document.body.append(pet);
  const speech = pet.querySelector("span")!;
  let x = -120,
    y = 0,
    timer = 0,
    exit = false,
    count = 0;
  let journey = 0;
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
    pet.className = name;
    speech.textContent = text;
    if (duration) timer = window.setTimeout(() => mood(""), duration);
    else if (!name)
      timer = window.setTimeout(() => mood("nap", "Z z z"), 30000);
  }
  function walk(to: number) {
    const id = ++journey,
      from = x,
      start = performance.now();
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : Math.abs(to - x) * 5;
    mood("walking");
    function frame(now: number) {
      if (id !== journey || pet.className !== "walking") return;
      const progress = duration
        ? Math.max(0, Math.min(1, (now - start) / duration))
        : 1;
      x = from + (to - from) * progress;
      place();
      if (progress < 1) requestAnimationFrame(frame);
      else if (exit) {
        pet.hidden = true;
        mood("away");
      } else mood("greeting", "Hullo!", 1500);
    }
    requestAnimationFrame(frame);
  }
  call.onclick = () => {
    if (drag) return;
    exit = !pet.hidden && !exit;
    call.setAttribute("aria-pressed", String(!exit));
    call.title = exit ? "Call McGummer" : "Send McGummer home";
    call.setAttribute("aria-label", call.title);
    pet.hidden = false;
    place();
    if (exit) {
      y = 0;
      walk(-125);
    } else walk(limit(innerWidth * 0.29 - 45));
  };
  pet.onpointerdown = (e) => {
    if (exit || drag || e.button !== 0) return;
    pet.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      left: x,
      bottom: y,
      id: e.pointerId,
      moved: false,
    };
    mood("");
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
    if (e.type === "pointerup") pat();
  }
  pet.onpointerup = pet.onpointercancel = release;
  function pat() {
    if (exit) return;
    count++;
    mood("loved", count % 5 === 0 ? "Again?" : "♥", 1250);
  }
  pet.onclick = (e) => {
    if (e.detail === 0) pat();
  };
  pet.oncontextmenu = (e) => {
    e.preventDefault();
    if (exit || drag) return;
    y = 0;
    walk(limit(x < innerWidth / 2 ? innerWidth * 0.72 : innerWidth * 0.2));
  };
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
