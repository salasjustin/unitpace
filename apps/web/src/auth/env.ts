export interface AuthEnv {
	DB: D1Database;
	BETTER_AUTH_SECRET: string;
	/** the deployment's public origin; sign-in and invite emails link here */
	BETTER_AUTH_URL: string;
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	/** unset: emails are logged, not sent */
	SMTP_HOST?: string;
	/** 587 (starttls) or 465 (tls); workers block 25 */
	SMTP_PORT?: string;
	SMTP_USER?: string;
	SMTP_PASS?: string;
	SMTP_FROM?: string;
	SMTP_FROM_NAME?: string;
	/** unset: the first-um setup endpoint answers 404 */
	SETUP_TOKEN?: string;
}
