// Commas between digits may be thousands separators in a single numeric expression.
export function ungroupNumbers(input) {
  let valid = true;
  const result = input.replace(/[\d.]+(?:,[\d.]+)+/g, token => {
    // A trailing sentence period belongs to prose, outside the numeric token.
    const number = token.replace(/\.$/, "");
    if (!/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(number)) valid = false;
    return token.replaceAll(",", "");
  });
  return valid ? result : null;
}
