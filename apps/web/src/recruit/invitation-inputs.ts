import * as z from "zod";
import { recruitSignUpInput } from "@/auth/recruit-inputs";

/** the token in a join link's address: public input, the same shape sign-up accepts for it */
export const invitationInput = z.object({
	token: recruitSignUpInput.shape.link,
});
