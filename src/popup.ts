export type PopupOptions = {
  title: string;
  message?: string;
  content?: HTMLElement;
  submit: string;
  destructive?: boolean;
  cancel?: boolean;
  focus?: HTMLElement;
  onSubmit?: () => void | Promise<void>;
};

export function popup(options: PopupOptions): Promise<boolean> {
  const prior = document.activeElement;
  const dialog = document.createElement("dialog");
  dialog.className = "uiPopup";
  dialog.ariaLabel = options.title;
  const form = document.createElement("form");
  const title = document.createElement("h2");
  title.textContent = options.title;
  form.append(title);
  if (options.message) {
    const message = document.createElement("p");
    message.textContent = options.message;
    form.append(message);
  }
  if (options.content) form.append(options.content);
  const error = document.createElement("div");
  error.role = "alert";
  const footer = document.createElement("footer");
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.onclick = () => dialog.close();
  if (options.cancel !== false) footer.append(cancel);
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = options.destructive ? "danger" : "accent";
  submit.textContent = options.submit;
  footer.append(submit);
  form.append(error, footer);
  dialog.append(form);
  dialog.onkeydown = (e) => e.stopPropagation();
  dialog.oncancel = (e) => {
    if (submit.disabled) e.preventDefault();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    cancel.disabled = submit.disabled = true;
    try {
      await options.onSubmit?.();
      dialog.close("ok");
    } catch (reason) {
      error.textContent =
        reason instanceof Error ? reason.message : String(reason);
      cancel.disabled = submit.disabled = false;
      options.focus?.focus();
    }
  };
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      if (prior instanceof HTMLElement && prior.isConnected)
        prior.focus({ preventScroll: true });
      resolve(dialog.returnValue === "ok");
    };
    document.body.append(dialog);
    dialog.showModal();
    (options.focus ?? (options.destructive ? cancel : submit)).focus();
  });
}
export function confirmAction(message: string, submit?: string) {
  const verb = message.match(
    /^(?:Permanently )?(delete|remove|disconnect|end combat|end|apply|begin|roll again|customize)\b/i,
  )?.[1];
  const destructive = /^(delete|remove|disconnect|end)/i.test(verb ?? "");
  return popup({
    message,
    title: destructive ? "Confirm change" : "Continue?",
    submit:
      submit ?? (verb ? verb[0].toUpperCase() + verb.slice(1) : "Continue"),
    destructive,
  });
}
export async function inform(message: string) {
  await popup({ message, title: "Gummer", submit: "OK", cancel: false });
}
export async function ask(
  title: string,
  value = "",
  type: "number" | "text" = "text",
) {
  const input = document.createElement("input");
  input.type = type;
  input.value = value;
  input.ariaLabel = title;
  input.onfocus = () => input.select();
  if (type === "number") input.required = true;
  return (await popup({ title, content: input, focus: input, submit: "Done" }))
    ? input.value
    : null;
}
