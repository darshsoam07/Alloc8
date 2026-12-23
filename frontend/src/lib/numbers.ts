export const ml = (m: string) => parseFloat(m); // display scaling only, never a financial calculation

/** Format a Decimal money string with thousands commas without changing its fractional precision. */
export function formatDecimalUsd(value: string): string {
  const [intPart, fracPart] = value.split(".");
  const parsed = Number(intPart);
  const formattedInt = Number.isFinite(parsed) ? parsed.toLocaleString("en-US") : intPart;
  return fracPart !== undefined ? `${formattedInt}.${fracPart}` : formattedInt;
}
