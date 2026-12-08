"use memo";

import type { StoreAddressSuggestion, StorePlaceAddress } from "@commerce/lib";
import { cn } from "#ui";
import { useEffect, useId, useRef, useState } from "react";
import type { AddressLookup } from "@template";
import { inputClass } from "../checkout/field";

// Ask once the shopper pauses, not on every keystroke (each request counts).
const DEBOUNCE_MS = 250;

/** The form's text input called `name` (AddressFields renders them all). */
function formInput(form: HTMLFormElement | null, name: string): HTMLInputElement | HTMLSelectElement | null {
	const element = form?.elements.namedItem(name);
	return element instanceof HTMLInputElement || element instanceof HTMLSelectElement ? element : null;
}

/** Fills the picked address into the form; a second line or province the place has no value for stays as typed. */
function fillForm(form: HTMLFormElement | null, input: HTMLInputElement, address: StorePlaceAddress) {
	input.value = address.address1 ?? input.value;
	for (const name of ["address2", "city", "postalCode", "provinceCode"] as const) {
		const field = formInput(form, name);
		const value = address[name];
		if (field && value) field.value = name === "provinceCode" ? value.toUpperCase() : value;
	}
}

type AddressAutocompleteProps = {
	lookup: AddressLookup;
	defaultValue: string;
};

/**
 * The street line with suggestions under it. Uncontrolled like the other fields: picking a suggestion
 * writes the address parts into the surrounding form. The country is the form's countryCode field.
 */
export function AddressAutocomplete({ lookup, defaultValue }: AddressAutocompleteProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const listId = useId();
	const [suggestions, setSuggestions] = useState<StoreAddressSuggestion[]>([]);
	const [active, setActive] = useState(-1);
	const [query, setQuery] = useState<string | null>(null);

	useEffect(() => {
		if (query === null) return;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			const countryCode = formInput(inputRef.current?.form ?? null, "countryCode")?.value ?? "";
			lookup
				.suggest(query, countryCode.toLowerCase(), controller.signal)
				.then((found) => {
					setSuggestions(found);
					setActive(-1);
				})
				.catch(() => undefined);
		}, DEBOUNCE_MS);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [query, lookup]);

	const close = () => {
		setQuery(null);
		setSuggestions([]);
		setActive(-1);
	};

	const pick = async (suggestion: StoreAddressSuggestion) => {
		close();
		const input = inputRef.current;
		if (!input) return;
		input.value = suggestion.mainText;
		const address = await lookup.pick(suggestion.placeId).catch(() => null);
		if (address) fillForm(input.form, input, address);
		formInput(input.form, "address2")?.focus();
	};

	const open = suggestions.length > 0;
	return (
		<div className="relative flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
			<label htmlFor={`${listId}-input`}>Address</label>
			<input
				ref={inputRef}
				id={`${listId}-input`}
				name="address1"
				autoComplete="address-line1"
				required
				defaultValue={defaultValue}
				className={inputClass}
				role="combobox"
				aria-expanded={open}
				aria-controls={listId}
				aria-autocomplete="list"
				aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
				onChange={(event) => setQuery(event.currentTarget.value)}
				onBlur={close}
				onKeyDown={(event) => {
					if (!open) return;
					if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						event.preventDefault();
						const step = event.key === "ArrowDown" ? 1 : -1;
						setActive((current) => (current + step + suggestions.length) % suggestions.length);
					} else if (event.key === "Enter" && active >= 0) {
						// Pick, don't submit the form.
						event.preventDefault();
						void pick(suggestions[active]);
					} else if (event.key === "Escape") {
						close();
					}
				}}
			/>
			{open ? (
				<div className="bg-card border-border absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-sm border shadow-lg">
					<ul id={listId} role="listbox" aria-label="Address suggestions">
						{suggestions.map((suggestion, index) => (
							<li
								key={suggestion.placeId}
								id={`${listId}-${index}`}
								role="option"
								aria-selected={index === active}
								// mousedown, not click: the input's blur would close the list first.
								onMouseDown={(event) => {
									event.preventDefault();
									void pick(suggestion);
								}}
								onMouseEnter={() => setActive(index)}
								className={cn("cursor-pointer px-3.5 py-2.5 text-[15px] font-normal", index === active && "bg-muted")}
							>
								{suggestion.mainText}
								{suggestion.secondaryText ? <span className="text-muted-foreground"> {suggestion.secondaryText}</span> : null}
							</li>
						))}
					</ul>
					<p className="text-muted-foreground border-border border-t px-3.5 py-1.5 text-right text-xs font-normal">{lookup.attribution}</p>
				</div>
			) : null}
		</div>
	);
}
