import { cn } from "#ui";

export const inputClass = "border-input bg-card focus-visible:ring-ring h-11 rounded-sm border px-3.5 text-[15px] font-normal outline-none focus-visible:ring-2";

type FieldProps = React.ComponentProps<"input"> & { label: string; name: string };

/** A labelled text input in the template's style. Uncontrolled: forms read it through FormData. */
export function Field({ label, name, className, ...props }: FieldProps) {
	return (
		<label className={cn("flex flex-col gap-1.5 text-sm font-medium", className)}>
			{label}
			<input name={name} className={inputClass} {...props} />
		</label>
	);
}

export const submitButton = "bg-primary text-primary-foreground rounded-pill h-12 px-7 text-[15px] font-semibold disabled:opacity-50";
