import { Link } from "react-router";
import type { StorefrontLinkComponent } from "@commerce/storefront-ui";

/** Module-level so the provider value stays referentially stable. */
export const RouterLink: StorefrontLinkComponent = ({ href, ...props }) => <Link to={href} {...props} />;
