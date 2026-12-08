import type { StorePrice } from "./catalog";

/**
 * Compare two non-negative decimal strings ("9.99" vs "10.00") exactly, without floats or a decimal library.
 * Money math lives in Postgres; this is only enough ordering to pick a "from" price.
 */
function compareAmounts(a: string, b: string): number {
  const [ai = "", af = ""] = a.split(".");
  const [bi = "", bf = ""] = b.split(".");
  const aInt = ai.replace(/^0+/, "");
  const bInt = bi.replace(/^0+/, "");
  if (aInt.length !== bInt.length) return aInt.length - bInt.length;
  if (aInt !== bInt) return aInt < bInt ? -1 : 1;
  const width = Math.max(af.length, bf.length);
  const aFrac = af.padEnd(width, "0");
  const bFrac = bf.padEnd(width, "0");
  return aFrac === bFrac ? 0 : aFrac < bFrac ? -1 : 1;
}

/** The cheapest price among variants that have one (listing "from" price), or null when none do. */
export function lowestPrice(variants: readonly { price: StorePrice | null }[]): StorePrice | null {
  let best: StorePrice | null = null;
  for (const v of variants) {
    if (v.price && (best === null || compareAmounts(v.price.amount, best.amount) < 0)) best = v.price;
  }
  return best;
}

/** The variant matching the chosen option values, or null when that combination doesn't exist. */
export function findVariantByOptions<V extends { options: Readonly<Record<string, string>> }>(
  variants: readonly V[],
  selection: Readonly<Record<string, string>>,
): V | null {
  return variants.find((v) => Object.entries(v.options).every(([title, value]) => selection[title] === value)) ?? null;
}
