import type { StoreCartLineItem } from "@commerce/lib";
import { cn } from "#ui";

export function LineThumbnail({ line, className }: { line: StoreCartLineItem; className?: string }) {
	return (
		<div className={cn("bg-muted shrink-0 overflow-hidden rounded-sm", className)}>
			{line.thumbnail ? <img src={line.thumbnail} alt="" className="h-full w-full object-cover" /> : null}
		</div>
	);
}
