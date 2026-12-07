// Supplement an explicit currency, percentage or accounting format in a delimited file.
export function delimitedNumber(display) {
  let s = String(display).trim();
  if (!s || s.length > 64) return null;
  const accounting = s.startsWith("(") && s.endsWith(")");
  if (accounting) s = s.slice(1, -1).trim();
  const m =
    /^([+-]?)\s*(\$?)\s*((?:[1-9]\d{0,2}(?:,\d{3})+|0|[1-9]\d*)(?:\.\d+)?)(%)?$/.exec(
      s,
    );
  if (
    !m ||
    (accounting && m[1]) ||
    (m[2] && m[4]) ||
    !(accounting || m[2] || m[4] || m[3].includes(","))
  )
    return null;
  const value =
    (Number(m[3].replaceAll(",", "")) * (accounting || m[1] === "-" ? -1 : 1)) /
    (m[4] ? 100 : 1);
  return Number.isFinite(value) ? value : null;
}
export function readDelimitedNumbers(name, sheets) {
  if (!/\.(csv|tsv)$/i.test(name)) return sheets;
  for (const sheet of sheets)
    for (const cell of sheet.cells) {
      if (cell.n != null || cell.formula || cell.issue) continue;
      const n = delimitedNumber(cell.display);
      if (n !== null) cell.n = n;
    }
  return sheets;
}
