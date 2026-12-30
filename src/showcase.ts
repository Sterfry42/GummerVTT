import { searchIndex } from "./searchTerms.ts";
import { actionButton, contextMenu, pickAction, type Action } from "./commands";
import { propertyField, searchField } from "./controls";
import { healthEditor } from "./health";
import { newBoard } from "./model";
import { face } from "./identity";
import { appearance, themes } from "./home";
import { confirmAction, ask, popup } from "./popup";
import { notify } from "./tabletop";
import type { Workspace } from "./storage";

// No database, campaign writes or network session in this route.
export function showcase(w: Workspace) {
  const host = document.createElement("main");
  host.className = "uiShowcase";
  document.body.append(host);
  function section(title: string) {
    const section = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = title;
    section.append(heading);
    host.append(section);
    return section;
  }
  const settings = section("Gummer · Components");
  const theme = document.createElement("select");
  theme.ariaLabel = "Theme";
  for (const [id, name] of themes) theme.add(new Option(name, id));
  theme.onchange = () => {
    w.layout.theme = theme.value;
    appearance(w);
  };
  settings.append(theme);
  appearance(w);
  actionButton(settings, {
    label: "Toggle narrow layout",
    run: () => host.classList.toggle("narrow"),
  });
  const board = newBoard(true);
  const selection = section("Selection");
  const actions: Action[] = board.tokens.map((t) => ({
    id: t.id,
    icon: () => face(w, { token: t }),
    label: t.name,
    run: () => select(t),
  }));
  function select(token: (typeof board.tokens)[number]) {
    selection.querySelector("nav")?.remove();
    const bar = document.createElement("nav");
    selection.append(bar);
    bar.append(face(w, { token }), token.name);
    const menu = actionButton(bar, { label: "Actions", run: () => {} });
    menu.onclick = bar.oncontextmenu = (e) =>
      contextMenu(e, [
        { label: "Select", children: actions, run: () => {} },
        { label: "Notify", run: () => notify(token.name) },
        ...actions,
        { label: "Clear", disabled: "Read only", run: () => {} },
      ]);
    actionButton(bar, {
      label: "Choose token",
      run: () => void pickAction("Choose token", actions),
    });
  }
  select(board.tokens[1]);
  const inspector = section("Inspector");
  propertyField(
    inspector,
    "Size",
    1,
    (value) => notify("Size " + value),
    "number",
  ).min = "1";
  const resource = document.createElement("div");
  inspector.append(resource);
  function health(hp: number) {
    resource.replaceChildren(
      healthEditor(
        "McGummer",
        hp,
        (amount, absolute) =>
          health(Math.max(0, absolute ? amount : hp + amount)),
        notify,
        () => theme.focus(),
      ),
    );
  }
  health(12);
  const inputs = section("Forms and feedback");
  searchField(inputs, "Search tokens", (term) => {
    const match = searchIndex(term, w);
    status.textContent =
      board.tokens.filter((t) => match(t.name) >= 0).length + " matches";
  });
  const status = document.createElement("small");
  status.role = "status";
  status.textContent = "No matches";
  inputs.append(status);
  const buttons = document.createElement("nav");
  inputs.append(buttons);
  actionButton(buttons, {
    label: "Rename",
    run: () => void ask("Token name", "McGummer"),
  }).className = "accent";
  actionButton(buttons, {
    label: "Delete",
    run: () => void confirmAction("Delete this example?"),
  });
  actionButton(buttons, {
    label: "Save",
    disabled: "Read only",
    run: () => {},
  });
  actionButton(buttons, {
    label: "Validate",
    run: () => {
      const input = document.createElement("input");
      input.ariaLabel = input.placeholder = "Quantity";
      void popup({
        title: "Quantity",
        content: input,
        focus: input,
        submit: "Apply",
        onSubmit: () => {
          if (!(Number(input.value) > 0))
            throw Error("Enter a positive quantity.");
        },
      });
    },
  });
  const progress = document.createElement("progress");
  progress.ariaLabel = "Loading";
  inputs.append(progress);
}
