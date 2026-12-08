/**
 * Amounts for one line, or the sum of many, as decimal strings rounded to the currency
 * (formulas on the rows: commerce managed/formulas). Identities that always hold:
 *   discountTotal = discountSubtotal + discountTaxTotal
 *   discountTaxTotal = originalTaxTotal - taxTotal
 *   total = subtotal - discountSubtotal + taxTotal
 *   originalTotal = subtotal + originalTaxTotal
 */
export interface StoreAmounts {
  /** Pre-tax, pre-discount. */
  subtotal: string;
  /** Discounts, pre-tax. */
  discountSubtotal: string;
  /** Tax that the discounts removed. */
  discountTaxTotal: string;
  /** What the customer sees as saved (tax-inclusive). */
  discountTotal: string;
  /** Tax after discounts. */
  taxTotal: string;
  /** Tax before discounts. */
  originalTaxTotal: string;
  /** What the customer pays. */
  total: string;
  /** Price before discounts, tax-inclusive. */
  originalTotal: string;
}
