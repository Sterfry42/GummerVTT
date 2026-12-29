// Follow the focus chain of the initiating modal. A native close normally
// destroys a Gummer dialog via onclose. Suppress just that event while the
// board is interactive so form fields, listeners and scroll positions survive.
export function suspendForBoard() {
  const focus = document.activeElement;
  const suspended: HTMLDialogElement[] = [];
  let dialog = focus?.closest("dialog:modal");
  while (dialog instanceof HTMLDialogElement) {
    suspended.unshift(dialog);
    dialog.addEventListener(
      "close",
      (event) => event.stopImmediatePropagation(),
      { capture: true, once: true },
    );
    dialog.close();
    dialog = document.activeElement?.closest("dialog:modal");
  }
  return () => {
    for (const d of suspended) if (d.isConnected && !d.open) d.showModal();
    if (focus instanceof HTMLElement && focus.isConnected)
      focus.focus({ preventScroll: true });
  };
}
