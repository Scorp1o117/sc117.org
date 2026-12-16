// Exact decimal strings for on-chain amounts. Everything here works on BigInt, so a wei value
// never goes through a float and 0.0001 BTC stays 0.0001 BTC.

/** raw / 10**decimals as a plain decimal string with trailing zeros removed. */
export function formatUnits(raw, decimals) {
  const value = BigInt(raw);
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  const whole = digits.slice(0, cut);
  const fraction = decimals > 0 ? digits.slice(cut).replace(/0+$/, "") : "";
  const text = fraction ? `${whole}.${fraction}` : whole;
  return negative ? `-${text}` : text;
}

/** "5.00" -> "5", "8.80" -> "8.8", "0.50" -> "0.5"; a value with no fraction is left alone. */
export function trimDecimals(amount) {
  if (typeof amount !== "string" || !amount.includes(".")) return String(amount ?? "");
  const trimmed = amount.replace(/0+$/, "").replace(/\.$/, "");
  return trimmed === "" || trimmed === "-" ? "0" : trimmed;
}
