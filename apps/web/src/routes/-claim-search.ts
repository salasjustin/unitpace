import * as z from "zod";

export const claimSearch = z.object({ token: z.string().optional() });
