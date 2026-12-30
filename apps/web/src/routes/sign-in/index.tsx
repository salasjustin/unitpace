import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/auth/client";
import { signInErrorSentence } from "@/auth/errors";
import { forwardSignedIn } from "@/auth/guards";
import { EMAIL_SIGN_IN_PATH, SIGNED_IN_PATH } from "@/auth/paths";
import { getSignInOptions } from "@/auth/seats.functions";
import { AuthPage } from "@/components/auth/auth-page";
import { SeatClosedNotice } from "@/components/auth/seat-closed-notice";
import {
	SignInForm,
	type SocialProvider,
} from "@/components/auth/sign-in-form";
import { unit } from "../-seat-shell";
import { readSignedInVisitor } from "../-signed-in-visitor";
import { signInSearch } from "./-search";

export const Route = createFileRoute("/sign-in/")({
	validateSearch: signInSearch,
	// an oauth bounce names its refusal here, and a failed google link does it to a signed-in seat
	beforeLoad: async ({ search }) => {
		if (!search.error) forwardSignedIn(await readSignedInVisitor());
	},
	loader: () => getSignInOptions(),
	component: SignInPage,
});

function SignInPage() {
	const providers = Route.useLoaderData();
	const { error: redirectError } = Route.useSearch();
	const navigate = useNavigate();
	const [errorCode, setErrorCode] = useState(redirectError ?? null);

	const onSocial = async (provider: SocialProvider) => {
		const result = await authClient.signIn.social({
			provider,
			callbackURL: SIGNED_IN_PATH,
		});
		if (result.error) setErrorCode(result.error.code ?? "");
	};

	const onSendCode = async (email: string) => {
		const result = await authClient.emailOtp.sendVerificationOtp({
			email,
			type: "sign-in",
		});
		if (result.error) {
			setErrorCode(result.error.code ?? "");
			return;
		}
		await navigate({ to: EMAIL_SIGN_IN_PATH, search: { email } });
	};

	return (
		<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
			{errorCode === "SEAT_CLOSED" ? (
				<SeatClosedNotice unitName={unit.name} />
			) : (
				<SignInForm
					providers={providers}
					error={errorCode === null ? null : signInErrorSentence(errorCode)}
					onSocial={onSocial}
					onSendCode={onSendCode}
				/>
			)}
		</AuthPage>
	);
}
