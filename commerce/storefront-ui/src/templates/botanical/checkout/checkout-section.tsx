import type { PropsWithChildren } from "react";

type CheckoutSectionProps = PropsWithChildren<{ step: number; title: string; done: boolean }>;

export function CheckoutSection({ step, title, done, children }: CheckoutSectionProps) {
	return (
		<section aria-labelledby={`checkout-step-${step}`} className="border-border border-b py-8 first:pt-0">
			<h2 id={`checkout-step-${step}`} className="font-display text-heading flex items-center gap-3 text-2xl">
				<span className={done ? "bg-primary text-primary-foreground rounded-pill flex size-8 items-center justify-center font-body text-sm font-semibold normal-case" : "border-border rounded-pill flex size-8 items-center justify-center border font-body text-sm font-semibold normal-case"} aria-hidden="true">
					{done ? "✓" : step}
				</span>
				{title}
				{done ? <span className="sr-only">(done)</span> : null}
			</h2>
			<div className="mt-5">{children}</div>
		</section>
	);
}
