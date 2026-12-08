/* Builders shared by the promotion samples. Shapes match commerce.promotion_actions' jsonb input. */

type Money = number | string;
export type Attributes = Record<string, string | number>;

export interface PromotionRule {
	attribute: string;
	operator: "eq" | "ne" | "in" | "gt" | "gte" | "lt" | "lte";
	values: string[];
}

export function line(id: string, quantity: number, subtotal: Money, o: { originalTotal?: Money; attributes?: Attributes; isDiscountable?: boolean } = {}) {
	return {
		id,
		quantity,
		subtotal,
		originalTotal: o.originalTotal ?? subtotal,
		attributes: o.attributes ?? {},
		isDiscountable: o.isDiscountable ?? true,
	};
}
export type Line = ReturnType<typeof line>;

export interface PromoOpts {
	type?: "fixed" | "percentage";
	target?: "order" | "items" | "shipping_methods";
	allocation?: "each" | "across" | "once" | null;
	maxQuantity?: number | null;
	inclusive?: boolean;
	limit?: number | null;
	used?: number;
	rules?: PromotionRule[];
	targetRules?: PromotionRule[];
	currency?: string | null;
	budget?: { type: "usage" | "spend"; limit: Money; used: Money } | null;
}

export function promo(code: string, value: Money, o: PromoOpts = {}) {
	return {
		id: `promo_${code}`,
		code,
		isTaxInclusive: o.inclusive ?? false,
		limit: o.limit ?? null,
		used: o.used ?? 0,
		rules: o.rules ?? [],
		budget: o.budget ?? null,
		method: {
			type: o.type ?? "fixed",
			value,
			target: o.target ?? "items",
			allocation: o.allocation === undefined ? null : o.allocation,
			maxQuantity: o.maxQuantity ?? null,
			currencyCode: o.currency ?? null,
			targetRules: o.targetRules ?? [],
		},
	};
}
export type Promo = ReturnType<typeof promo>;

// item1: 2 x 125 = 250 ; item2: 1 x 150 = 150 ; order 400
export const I1 = () => line("i1", 2, 250);
export const I2 = () => line("i2", 1, 150);
export const ctx = (items: Line[], extra: { attributes?: Attributes; shippingMethods?: Line[]; currencyCode?: string } = {}) => ({
	currencyCode: extra.currencyCode ?? "usd",
	attributes: extra.attributes ?? {},
	items,
	shippingMethods: extra.shippingMethods ?? [],
});
export type Context = ReturnType<typeof ctx>;
