/**
 * Where to go after signing in: a market-relative path from ?returnTo= (e.g. "/checkout"), or the account.
 * Only plain paths: never another origin ("//evil.example", "https://...").
 */
export function safeReturnTo(value: string | null | undefined): string {
	return value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/account";
}
