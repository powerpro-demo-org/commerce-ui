"use memo";

import { useState } from "react";

type PromoCodeFormProps = {
	codes: readonly string[];
	busy: boolean;
	onApply: (code: string) => void;
	onRemove: (code: string) => void;
};

export function PromoCodeForm({ codes, busy, onApply, onRemove }: PromoCodeFormProps) {
	const [code, setCode] = useState("");
	return (
		<div>
			<form
				className="flex gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					const trimmed = code.trim();
					if (!trimmed) return;
					onApply(trimmed);
					setCode("");
				}}
			>
				<label htmlFor="promo-code" className="sr-only">
					Promotion code
				</label>
				<input
					id="promo-code"
					value={code}
					onChange={(event) => setCode(event.target.value)}
					placeholder="Promotion code"
					autoComplete="off"
					className="border-input bg-card rounded-pill h-11 min-w-0 flex-1 border px-4 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
				/>
				<button type="submit" disabled={busy || !code.trim()} className="border-primary text-primary rounded-pill h-11 border-[1.5px] px-5 text-sm font-semibold disabled:opacity-40">
					Apply
				</button>
			</form>
			{codes.length > 0 ? (
				<ul className="mt-3 flex flex-wrap gap-2">
					{codes.map((applied) => (
						<li key={applied} className="bg-secondary text-secondary-foreground rounded-pill flex h-9 items-center gap-2 pr-1.5 pl-4 text-sm font-semibold">
							{applied}
							<button type="button" disabled={busy} aria-label={`Remove code ${applied}`} className="flex size-7 items-center justify-center rounded-full disabled:opacity-40" onClick={() => onRemove(applied)}>
								×
							</button>
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}
