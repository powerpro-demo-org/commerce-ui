import type { StoreAddress } from "@commerce/lib";

/** An address as a few lines of text (name, street, city, country). */
export function AddressLines({ address, className }: { address: StoreAddress; className?: string }) {
	return (
		<address className={className ?? "text-muted-foreground leading-relaxed not-italic"}>
			{[address.firstName, address.lastName].filter(Boolean).join(" ")}
			{address.company ? (
				<>
					<br />
					{address.company}
				</>
			) : null}
			<br />
			{[address.address1, address.address2].filter(Boolean).join(", ")}
			<br />
			{[address.postalCode, address.city, address.provinceCode?.toUpperCase()].filter(Boolean).join(" ")}
			<br />
			{address.countryCode.toUpperCase()}
		</address>
	);
}

/** One line, for choice lists: "Ada Lovelace, 1 Market St, San Francisco". */
export function addressSummary(address: StoreAddress): string {
	return [[address.firstName, address.lastName].filter(Boolean).join(" "), address.address1, address.city].filter(Boolean).join(", ");
}

const FIELDS = ["firstName", "lastName", "company", "address1", "address2", "city", "postalCode", "provinceCode", "countryCode", "phone"] as const;

/** Same address (empty and missing fields alike). */
export function sameAddress(a: StoreAddress | null, b: StoreAddress | null): boolean {
	if (!a || !b) return false;
	return FIELDS.every((field) => (a[field] ?? null) === (b[field] ?? null));
}
