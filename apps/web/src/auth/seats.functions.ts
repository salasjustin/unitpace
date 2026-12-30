import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { authDeps, getAuth } from "./get-auth.server";
import { closeAs, inviteAs, resendAs } from "./seat-actions.server";
import {
	claimTokenInput,
	closeSeatInput,
	inviteInput,
	seatRefInput,
} from "./seat-inputs";
import { seatRequired } from "./seat-required";
import { getCurrentSeat, readClaimToken } from "./seats.server";
import { missingPersistencyFor } from "./signed-in.server";

/** the signed-in seat for guards and the shell, with the um nav's persistency count, or null */
export const getSignedInSeat = createServerFn({ method: "GET" }).handler(
	async () => {
		setResponseHeader("Cache-Control", "no-store");
		const db = getDb();
		const seat = await getCurrentSeat(getAuth(), db, getRequest().headers);
		if (!seat) return null;
		const persistencyMissing = await missingPersistencyFor(
			db,
			seat.role,
			manilaDate(),
		);
		return { seat, persistencyMissing };
	},
);

/** which provider buttons sign-in and claim can show */
export const getSignInOptions = createServerFn({ method: "GET" }).handler(
	() => {
		const { env } = authDeps();
		return {
			google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
		};
	},
);

/** public: the token is the credential. null when the link is dead */
export const previewClaim = createServerFn({ method: "GET" })
	.validator(claimTokenInput)
	.handler(({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readClaimToken(authDeps(), data.token);
	});

export const inviteSeat = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(inviteInput)
	.handler(({ data, context }) => inviteAs(authDeps(), context.seat, data));

export const resendSeatInvite = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(seatRefInput)
	.handler(({ data, context }) =>
		resendAs(authDeps(), context.seat, data.seatId),
	);

export const closeTeamSeat = createServerFn({ method: "POST" })
	.middleware([seatRequired])
	.validator(closeSeatInput)
	.handler(({ data, context }) =>
		closeAs(authDeps(), context.seat, data.seatId, data.terminationDate),
	);
