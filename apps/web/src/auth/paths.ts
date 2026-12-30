/** app pages the emails and oauth redirects land on; the route seat mounts them */
export const CLAIM_PATH = "/claim";
export const EMAIL_SIGN_IN_PATH = "/sign-in/email";
export const SIGN_IN_PATH = "/sign-in";
/** a recruit's own status page; the step email links here */
export const RECRUIT_PATH = "/recruit";
/** sends a freshly signed-in visitor on to their role's home */
export const SIGNED_IN_PATH = "/signed-in";

export const EMAIL_CODE_TTL_SECONDS = 15 * 60;
export const EMAIL_CODE_WRONG_ENTRIES = 5;
export const CLAIM_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
