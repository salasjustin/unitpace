import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/auth/client";
import { signInErrorSentence } from "@/auth/errors";
import { SIGNED_IN_PATH } from "@/auth/paths";
import { AuthPage } from "@/components/auth/auth-page";
import { EmailCodeForm } from "@/components/auth/email-code-form";
import { SeatClosedNotice } from "@/components/auth/seat-closed-notice";
import { unit } from "../-seat-shell";
import { emailSignInSearch } from "./-search";

// the emailed link lands here with both filled; signing in waits for a tap so a mail scanner opening the link can't spend the code
export const Route = createFileRoute("/sign-in/email")({
	validateSearch: emailSignInSearch,
	component: EmailCodePage,
});

function EmailCodePage() {
	const search = Route.useSearch();
	const navigate = useNavigate();
	const [errorCode, setErrorCode] = useState<string | null>(null);

	const onSignIn = async ({ email, code }: { email: string; code: string }) => {
		const result = await authClient.signIn.emailOtp({ email, otp: code });
		if (result.error) {
			setErrorCode(result.error.code ?? "");
			return;
		}
		await navigate({ to: SIGNED_IN_PATH });
	};

	const onSendNewCode = async (email: string) => {
		const result = await authClient.emailOtp.sendVerificationOtp({
			email,
			type: "sign-in",
		});
		setErrorCode(result.error ? (result.error.code ?? "") : null);
		return !result.error;
	};

	return (
		<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
			{errorCode === "SEAT_CLOSED" ? (
				<SeatClosedNotice unitName={unit.name} />
			) : (
				<EmailCodeForm
					email={search.email}
					code={search.code}
					error={errorCode === null ? null : signInErrorSentence(errorCode)}
					onSignIn={onSignIn}
					onSendNewCode={onSendNewCode}
				/>
			)}
		</AuthPage>
	);
}
