export function CartButton({ count, onClick }: { count: number; onClick: () => void }) {
	return (
		<button type="button" onClick={onClick} aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`} className="flex items-center gap-1.5 p-2.5">
			<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
				<path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5 8z" />
				<path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
			</svg>
			{count > 0 ? (
				<span className="bg-primary text-primary-foreground rounded-pill flex h-5 min-w-5 items-center justify-center px-1.5 text-xs font-semibold tabular-nums">{count}</span>
			) : null}
		</button>
	);
}
