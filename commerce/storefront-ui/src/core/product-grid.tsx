import { cn } from "#ui";

/** Layout only: children are the grid cells (Assembly pattern, no render-prop slots). */
export function ProductGrid({ className, ...props }: React.ComponentProps<"ul">) {
	return <ul className={cn("grid grid-cols-2 gap-6 md:grid-cols-3", className)} {...props} />;
}
