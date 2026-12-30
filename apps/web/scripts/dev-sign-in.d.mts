// the shape vite.config.ts sees; the script itself is plain js, run by node as a command too
export interface LocalSeat {
	id: string;
	email: string;
	name: string;
	role: string;
	status: string;
}

export declare function localSeats(): Pick<LocalSeat, "email" | "role">[];

export declare function mintClaimLink(options: {
	email?: string;
	origin: string;
	// a seat with a live session comes back unminted, its link null
	unlessLive?: boolean;
}): (LocalSeat & { link: string | null }) | null;
