// Template-agnostic, token-driven building blocks.
export * from "./core/cart-summary";
export * from "./core/checkout-progress";
export * from "./core/format";
export * from "./core/market";
export * from "./core/option-picker";
export * from "./core/price-tag";
export * from "./core/product-card";
export * from "./core/product-grid";
export * from "./core/storefront-link";

// Theme contract and template interface.
export * from "./template";
export * from "./theme";

// Templates (the app's registry picks one by commerce.site.template).
export { botanical } from "./templates/botanical";
