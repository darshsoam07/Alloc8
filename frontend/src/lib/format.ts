/** Display formatting by string operations only, so the backend's digits are never re-rounded.
 *  The sign goes before the currency symbol, and a zero is never shown as negative. */
export function formatFigure(value: string, prefix = "", suffix = ""): string {
  const negative = value.startsWith("-") && /[1-9]/.test(value);
  const [int, frac] = value.replace(/^-/, "").split(".");
  return (negative ? "-" : "") + prefix + int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac === undefined ? "" : `.${frac}`) + suffix;
}
