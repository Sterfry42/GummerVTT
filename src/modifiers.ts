export let shift = false;
function update(value: boolean) {
  if (value === shift) return;
  shift = value;
  document.body.classList.toggle("alternate", shift);
  window.dispatchEvent(new Event("alternate-change"));
}
window.addEventListener("keydown", (e) => update(e.shiftKey), true);
window.addEventListener("keyup", (e) => update(e.shiftKey), true);
window.addEventListener("pointerdown", (e) => update(e.shiftKey), true);
window.addEventListener("blur", () => update(false));
