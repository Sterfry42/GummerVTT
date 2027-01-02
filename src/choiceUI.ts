import type { Record5 } from "./packages/revised";
export function categories(
  host: HTMLElement,
  names: string[],
  selected: string,
  choose: (value: string) => void,
) {
  const filter = document.createElement("select");
  filter.ariaLabel = "Filter by category";
  filter.add(new Option("All categories", ""));
  for (const n of [...new Set(names)].sort()) filter.add(new Option(n, n));
  filter.value = selected;
  filter.onchange = () => choose(filter.value);
  host.append(filter);
  return filter;
}
export function paragraphs(r: Record5) {
  return r.text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^related rule$/i.test(s));
}
export function ruleText(
  host: HTMLElement,
  r: Record5,
  rows: Record5[],
  open: (other: Record5) => void,
) {
  const names = new Map(
    rows
      .filter((x) => x !== r && x.name.length > 3 && r.text.includes(x.name))
      .map((x) => [x.name, x]),
  );
  const terms = [...names.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = terms.length
    ? new RegExp("(?<![\\w])(?:" + terms.join("|") + ")(?![\\w])", "g")
    : null;
  for (const line of paragraphs(r)) {
    const heading =
      line.length < 60 && !/[.:!?]$/.test(line) && !line.includes(":");
    const p = document.createElement(heading ? "h3" : "p");
    host.append(p);
    let i = 0;
    if (pattern)
      for (const m of line.matchAll(pattern)) {
        p.append(line.slice(i, m.index));
        const b = document.createElement("button");
        b.className = "inlineRule";
        b.textContent = m[0];
        b.onclick = () => open(names.get(m[0])!);
        p.append(b);
        i = m.index! + m[0].length;
      }
    p.append(line.slice(i));
  }
}
