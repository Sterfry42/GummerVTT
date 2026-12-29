export function propertyField(
  host: HTMLElement,
  label: string,
  value: string | number,
  change: (value: string) => void,
  type: "text" | "number" = "text",
) {
  const row = document.createElement("label");
  row.className = "propertyField";
  const input = document.createElement("input");
  input.type = type;
  input.value = String(value);
  input.ariaLabel = label;
  input.onchange = () => {
    if (input.reportValidity()) {
      change(input.value);
      value = input.value;
    }
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      input.blur();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      input.value = String(value);
      input.blur();
    }
  };
  row.append(label, input);
  host.append(row);
  return input;
}
export function searchField(
  host: HTMLElement,
  label: string,
  filter: (term: string) => void,
) {
  const field = document.createElement("input");
  field.type = "search";
  field.placeholder = field.ariaLabel = label;
  field.autocomplete = "off";
  field.oninput = () => filter(field.value);
  host.append(field);
  return field;
}
