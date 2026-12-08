type QuantityStepperProps = {
	quantity: number;
	/** Names the line for screen readers: "Decrease quantity of Classic Tee". */
	label: string;
	disabled: boolean;
	onChange: (quantity: number) => void;
};

export function QuantityStepper({ quantity, label, disabled, onChange }: QuantityStepperProps) {
	const button = "flex size-11 items-center justify-center text-lg disabled:opacity-40";
	return (
		<div className="border-input rounded-pill inline-flex items-center border">
			<button type="button" className={button} aria-label={`Decrease quantity of ${label}`} disabled={disabled || quantity <= 1} onClick={() => onChange(quantity - 1)}>
				−
			</button>
			<span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">
				{quantity}
			</span>
			<button type="button" className={button} aria-label={`Increase quantity of ${label}`} disabled={disabled} onClick={() => onChange(quantity + 1)}>
				+
			</button>
		</div>
	);
}
