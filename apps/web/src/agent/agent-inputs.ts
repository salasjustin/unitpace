import * as z from "zod";

/** a uuid the challenge's create minted; never prose */
export const myChallengeInput = z.object({ challengeId: z.uuid() });
