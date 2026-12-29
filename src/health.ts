import {actionButton} from "./commands"
export function healthEditor(name:string,hp:number,change:(amount:number,absolute?:boolean)=>void,notify:(message:string)=>void,restore:()=>void){
    const row = document.createElement("div");
    row.className = "entityLine vitals";
    actionButton(row, {
      label: "−",
      run: () => change(-1),
    }).ariaLabel = "Lose health";
    const field = document.createElement("input");
    field.ariaLabel = "Health for " + name;
    field.value = String(hp);
    field.title = "Enter health or an adjustment such as +5 or -3";
    field.onfocus = () => field.select();
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
      if (e.key === "Escape") {
        e.preventDefault();e.stopPropagation();field.value = String(hp);
        field.blur();
        restore();
      }
    };
    field.onchange = () => {
      const text = field.value.trim();
      if (!/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
        field.value = String(hp);
        notify("Enter a number, +5 or -3");
        return;
      }
      change(Number(text), !/^[+-]/.test(text))
    };
    row.append(field, "HP");
    actionButton(row, {
      label: "+",
      run: () => change(1),
    }).ariaLabel = "Gain health";
    return row;
}
