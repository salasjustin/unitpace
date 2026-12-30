import { getSignedInRecruit } from "@/auth/recruits.functions";
import { getSignedInSeat } from "@/auth/seats.functions";

/** the signed-in seat, else the signed-in recruit, else null; the recruit is read only without a seat */
export const readSignedInVisitor = async () =>
	(await getSignedInSeat()) ?? (await getSignedInRecruit());
