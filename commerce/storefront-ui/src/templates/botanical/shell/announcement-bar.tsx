export function AnnouncementBar({ messages }: { messages: readonly string[] }) {
	if (messages.length === 0) return null;
	return (
		<div className="bg-highlight text-highlight-foreground flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 py-2.5 text-center text-[13px] tracking-[0.02em]">
			{messages.map((message, index) => (
				<span key={index}>{message}</span>
			))}
		</div>
	);
}
