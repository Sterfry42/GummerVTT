export function parseDice(expression: string) {
  const match = /^(\d{0,3})d(\d{1,4})(?:\s*([+-])\s*(\d{1,4}))?$/i.exec(
    expression.trim(),
  );
  if (!match) throw Error("Try d20 or 2d6 + 3.");
  const count = Number(match[1] || 1),
    sides = Number(match[2]),
    bonus = Number(match[4] || 0) * (match[3] === "-" ? -1 : 1);
  if (count < 1 || count > 100 || sides < 2 || sides > 1000)
    throw Error("Use 1–100 dice with 2–1000 sides each.");
  return {
    count,
    sides,
    bonus,
    label: count + "d" + sides + (bonus > 0 ? "+" : "") + (bonus || ""),
  };
}
export function rollMode(expression: string, mode = 0, random = Math.random) {
  const result = roll(expression, random);
  if (!mode) return result;
  if (![1, -1].includes(mode) || !/^1d20([+-]\d+)?$/.test(result.label))
    throw Error("Advantage and disadvantage require one d20.");
  const other = roll(expression, random);
  result.total =
    mode === 1
      ? Math.max(result.total, other.total)
      : Math.min(result.total, other.total);
  result.values.push(...other.values);
  result.label += mode === 1 ? " ADV" : " DIS";
  return result;
}
export function roll(expression: string, random = Math.random) {
  const { count, sides, bonus, label } = parseDice(expression);
  const values = Array.from(
    { length: count },
    () => 1 + Math.floor(random() * sides),
  );
  return {
    label,
    values,
    total: values.reduce((a, b) => a + b, bonus),
  };
}
