"use memo";

import type { StoreOptionPicker } from "@commerce/lib";
import { Button } from "#ui";

type OptionPickerProps = {
	picker: StoreOptionPicker;
	value: string | undefined;
	onChange: (value: string) => void;
};

// rounded-pill! beats the Button's own rounded-md, which tailwind-merge can't see as a conflict (custom utility).
export function OptionPicker({ picker, value, onChange }: OptionPickerProps) {
	return (
		<fieldset>
			<legend className="text-sm font-medium">{picker.title}</legend>
			<div className="mt-2 flex flex-wrap gap-2">
				{picker.values.map((option) => (
					<Button key={option} type="button" size="sm" variant={value === option ? "default" : "outline"} className="rounded-pill!" aria-pressed={value === option} onClick={() => onChange(option)}>
						{option}
					</Button>
				))}
			</div>
		</fieldset>
	);
}
