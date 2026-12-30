import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/auth/client";
import { signInErrorSentence } from "@/auth/errors";
import { SIGN_IN_PATH, SIGNED_IN_PATH } from "@/auth/paths";
import { getSignInOptions, previewClaim } from "@/auth/seats.functions";
import { AuthCard, AuthPage, FormAlert } from "@/components/auth/auth-page";
import { type ClaimMethod, ClaimSeat } from "@/components/auth/claim-seat";
import { SeatClosedNotice } from "@/components/auth/seat-closed-notice";
import { claimSearch } from "./-claim-search";
import { unit } from "./-seat-shell";

export const Route = createFileRoute("/claim")({
	validateSearch: claimSearch,
	loaderDeps: ({ search }) => ({ token: search.token }),
	loader: async ({ deps }) => {
		const [preview, providers] = await Promise.all([
			deps.token ? previewClaim({ data: { token: deps.token } }) : null,
			getSignInOptions(),
		]);
		return { preview, providers };
	},
	component: ClaimPage,
});

function ClaimPage() {
	const { preview, providers } = Route.useLoaderData();
	const { token } = Route.useSearch();
	const navigate = useNavigate();
	const [errorCode, setErrorCode] = useState<string | null>(null);

	if (!preview || !token) {
		return (
			<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
				<AuthCard>
					<h1 className="font-display text-h3">Claim your seat</h1>
					<FormAlert message={signInErrorSentence("CLAIM_LINK_INVALID")} />
					<Link to={SIGN_IN_PATH} className="text-ui">
						Go to sign in
					</Link>
				</AuthCard>
			</AuthPage>
		);
	}

	if (errorCode === "SEAT_CLOSED") {
		return (
			<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc}>
				<SeatClosedNotice unitName={unit.name} />
			</AuthPage>
		);
	}

	// the double-tap guard is ClaimSeat's: it calls this once per claim
	const onClaim = async (method: ClaimMethod) => {
		const accepted = await authClient.seatClaim.accept({ token });
		if (accepted.error) {
			setErrorCode(accepted.error.code ?? "");
			return;
		}
		if (method === "email") {
			await navigate({ to: SIGNED_IN_PATH });
			return;
		}
		// the seat is claimed and signed in; a failed link leaves email sign-in working
		const linked = await authClient.linkSocial({
			provider: method,
			callbackURL: SIGNED_IN_PATH,
		});
		if (linked.error) setErrorCode(linked.error.code ?? "");
	};

	return (
		<AuthPage unitName={unit.name} unitMarkSrc={unit.markSrc} width="wide">
			<ClaimSeat
				seat={preview}
				unitName={unit.name}
				providers={providers}
				error={errorCode === null ? null : signInErrorSentence(errorCode)}
				onClaim={onClaim}
			/>
		</AuthPage>
	);
}
