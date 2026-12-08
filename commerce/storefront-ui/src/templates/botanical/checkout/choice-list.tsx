import type { ReactNode } from "react";

type Choice = { id: string; label: string; detail?: ReactNode };

type ChoiceListProps = {
	/** Names the radio group ("Shipping method"). */
	legend: string;
	choices: readonly Choice[];
	selected: string | null;
	disabled: boolean;
	onSelect: (id: string) => void;
};

/** Radio cards that submit on change: picking one is the whole step. */
export function ChoiceList({ legend, choices, selected, disabled, onSelect }: ChoiceListProps) {
	return (
		<fieldset className="flex flex-col gap-2.5" disabled={disabled}>
			<legend className="sr-only">{legend}</legend>
			{choices.map((choice) => (
				<label
					key={choice.id}
					className={
						choice.id === selected
							? "border-primary bg-accent flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-lg border-2 px-4 py-3"
							: "border-input bg-card flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-lg border px-4 py-3"
					}
				>
					<span className="flex items-center gap-3">
						<input type="radio" name={legend} value={choice.id} checked={choice.id === selected} onChange={() => onSelect(choice.id)} className="accent-primary size-4" />
						<span className="text-[15px] font-medium">{choice.label}</span>
					</span>
					{choice.detail ? <span className="text-[15px] tabular-nums">{choice.detail}</span> : null}
				</label>
			))}
		</fieldset>
	);
}
