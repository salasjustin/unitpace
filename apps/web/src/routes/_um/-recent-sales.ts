import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { getRecentSales } from "@/carrier/issued-sales.functions";
import type { RecentSalesPage } from "@/carrier/issued-sales.server";

export interface RecentSales {
	/** every page read so far, as one list, and where the next would start */
	recentSales: RecentSalesPage;
	/** reads the next page onto the list; rejects when the read fails, leaving the list as it was */
	onLoadMore: () => Promise<void>;
}

/**
 * production's issued sales list past the loader's first page. a re-read of the route (the period
 * toggle, a saved target) hands a new first page and the list starts over from it
 */
export function useRecentSales(firstPage: RecentSalesPage): RecentSales {
	// through the router: once the session dies, `umRequired` answers with a redirect it follows
	const readPage = useServerFn(getRecentSales);
	const [held, setHeld] = useState({ from: firstPage, shown: firstPage });
	const reading = useRef<Promise<void> | null>(null);

	const shown = held.from === firstPage ? held.shown : firstPage;
	if (held.from !== firstPage) setHeld({ from: firstPage, shown: firstPage });

	const onLoadMore = () => {
		const after = shown.next;
		if (!after) return Promise.resolve();
		// a second press lands on the read already under way, not a second copy of the same page
		reading.current ??= readPage({ data: { after } })
			.then((page) => {
				// a redirect resolves to nothing once the router has taken it
				if (!page) return;
				setHeld((prev) =>
					// the route read again while this page was on its way: it belongs to a list now gone
					prev.shown.next !== after
						? prev
						: {
								from: prev.from,
								shown: {
									rows: [...prev.shown.rows, ...page.rows],
									next: page.next,
								},
							},
				);
			})
			.finally(() => {
				reading.current = null;
			});
		return reading.current;
	};

	return { recentSales: shown, onLoadMore };
}
