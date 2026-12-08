import { isRouteErrorResponse } from "react-router";

/** 404s and other thrown responses show their text; anything else stays generic. */
export function ErrorMessage({ error, homeHref }: { error: unknown; homeHref: string }) {
	const notFound = isRouteErrorResponse(error) && error.status === 404;
	return (
		<div className="mx-auto max-w-2xl px-4 py-24 text-center">
			<h1 className="font-display text-heading text-3xl">{notFound ? "Not found" : "Something went wrong"}</h1>
			<p className="text-muted-foreground mt-3">{isRouteErrorResponse(error) ? String(error.data) : "Please try again in a moment."}</p>
			<a href={homeHref} className="mt-6 inline-block underline">
				Back to the shop
			</a>
		</div>
	);
}
