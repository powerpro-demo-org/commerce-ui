import type { Config } from "@react-router/dev/config";

export default {
	ssr: true,
	// The root route's middleware finds the request's org by its hostname (app/lib/door/org.server.ts).
	future: { unstable_middleware: true },
} satisfies Config;
