import type { StorefrontTemplate } from "@template";
import { botanicalEmails } from "./emails";
import { BotanicalAccount } from "./pages/account";
import { BotanicalAccountAddresses } from "./pages/account-addresses";
import { BotanicalAccountOrder } from "./pages/account-order";
import { BotanicalCart } from "./pages/cart";
import { BotanicalCheckout } from "./pages/checkout";
import { BotanicalHome } from "./pages/home";
import { BotanicalOrder } from "./pages/order";
import { BotanicalProduct } from "./pages/product";
import { BotanicalSignIn } from "./pages/sign-in";
import { BotanicalShell } from "./shell/shell";
import { botanicalTheme } from "./theme";

export const botanical: StorefrontTemplate = {
	id: "botanical",
	theme: botanicalTheme,
	emails: botanicalEmails,
	Shell: BotanicalShell,
	pages: {
		Home: BotanicalHome,
		Product: BotanicalProduct,
		Cart: BotanicalCart,
		Checkout: BotanicalCheckout,
		Order: BotanicalOrder,
		SignIn: BotanicalSignIn,
		Account: BotanicalAccount,
		AccountOrder: BotanicalAccountOrder,
		AccountAddresses: BotanicalAccountAddresses,
	},
};
