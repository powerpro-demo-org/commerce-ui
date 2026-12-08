import { findVariantByOptions, lowestPrice } from "../store";
import type { SampleResult } from "./sample-result";

function checkStoreHelpers(): SampleResult[] {
  const p = (amount: string) => ({ amount, currencyCode: "usd", isTaxInclusive: false });
  const variants = [
    { id: "s", options: { Size: "S" }, price: p("10.00") },
    { id: "m", options: { Size: "M" }, price: p("9.99") },
    { id: "l", options: { Size: "L" }, price: null },
  ];
  return [
    { name: "lowestPrice: 9.99 < 10.00, null ignored", ok: lowestPrice(variants)?.amount === "9.99" },
    { name: "lowestPrice: no priced variant -> null", ok: lowestPrice([{ price: null }]) === null },
    { name: "lowestPrice: integer part by magnitude (9.50 < 10.00, not string order)", ok: lowestPrice([{ price: p("10.00") }, { price: p("9.50") }])?.amount === "9.50" },
    { name: "lowestPrice: fraction padded (1.5 > 1.25)", ok: lowestPrice([{ price: p("1.5") }, { price: p("1.25") }])?.amount === "1.25" },
    { name: "lowestPrice: zero-digit currency (980 < 1200)", ok: lowestPrice([{ price: p("1200") }, { price: p("980") }])?.amount === "980" },
    { name: "lowestPrice: tie keeps first", ok: lowestPrice([{ price: p("5.0") }, { price: p("5.00") }])?.amount === "5.0" },
    { name: "findVariantByOptions: Size M -> m", ok: findVariantByOptions(variants, { Size: "M" })?.id === "m" },
    { name: "findVariantByOptions: missing combination -> null", ok: findVariantByOptions(variants, { Size: "XL" }) === null },
    { name: "findVariantByOptions: option-less product -> its only variant", ok: findVariantByOptions([{ id: "only", options: {} }], {})?.id === "only" },
  ];
}

export function runStoreSamples(): SampleResult[] {
  return checkStoreHelpers();
}
