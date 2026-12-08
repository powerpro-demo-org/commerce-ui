"use memo";

import { useEffect, useRef, useState } from "react";

/**
 * Whether the change in flight is the one this form started (`busy` is shared: at checkout another step
 * may be the one running). On from `start()` until `busy` next goes from true back to false.
 */
export function useSubmitting(busy: boolean): { submitting: boolean; start(): void } {
	const [started, setStarted] = useState(false);
	const wasBusy = useRef(busy);
	useEffect(() => {
		if (wasBusy.current && !busy) setStarted(false);
		wasBusy.current = busy;
	}, [busy]);
	return { submitting: started, start: () => setStarted(true) };
}
