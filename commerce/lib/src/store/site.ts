/** A link in the site's nav or footer. `href` is market-relative ("/products/x"); the storefront adds the /{lang}-{country} prefix. */
export interface StoreSiteLink {
  label: string;
  href: string;
}

export interface StoreSiteFooter {
  tagline?: string;
  columns?: { title: string; links: StoreSiteLink[] }[];
}

/** The storefront's site settings (commerce.site, one row per org). */
export interface StoreSite {
  name: string;
  logoUrl: string | null;
  /** Which template renders the pages (commerce/storefront-ui/src/templates/<name>). */
  template: string;
  /**
   * Overrides of the template's theme tokens, keyed by token name without the leading "--".
   * Unvalidated here: the storefront keeps only tokens its template declares and safe values.
   */
  theme: Record<string, string>;
  /** Stylesheet URLs for the fonts the theme names. Empty = the template's own. */
  fontStylesheets: string[];
  nav: StoreSiteLink[];
  footer: StoreSiteFooter;
  announcements: string[];
  /** Lowercase ISO 3166-1 alpha-2; where "/" redirects. */
  defaultCountry: string;
  /** ISO 639-1; the only language served until translations land. */
  defaultLanguage: string;
}

/**
 * What a shopper email needs of the site (commerce.email_site): its template renders the email, `theme` overrides that
 * template's tokens like the storefront's, and `url` starts the links (null: not known yet, links left out).
 */
export interface StoreEmailSite extends Pick<StoreSite, "name" | "logoUrl" | "template" | "theme"> {
  url: string | null;
}
