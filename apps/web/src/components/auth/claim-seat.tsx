import { CheckIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
	AuthButtonLabel,
	AuthCard,
	authControl,
	FormAlert,
	MethodDivider,
} from "./auth-page";
import {
	type ProviderOptions,
	providerLabel,
	type SocialProvider,
} from "./sign-in-form";

export type ClaimMethod = SocialProvider | "email";

export type ClaimSeatProps = {
	seat: { name: string; email: string; agentCode: string | null };
	unitName: string;
	providers: ProviderOptions;
	/** a sentence from signInErrorSentence, or null */
	error: string | null;
	/** spends the link; resolves when it failed or once the page has moved on */
	onClaim: (method: ClaimMethod) => Promise<void>;
	className?: string;
};

export function ClaimSeat({
	seat,
	unitName,
	providers,
	error,
	onClaim,
	className,
}: ClaimSeatProps) {
	const [claiming, setClaiming] = useState<ClaimMethod | null>(null);
	// the link works once: a second tap while the first is in flight would spend it
	const inFlight = useRef(false);

	const claimWith = async (method: ClaimMethod) => {
		if (inFlight.current) return;
		inFlight.current = true;
		setClaiming(method);
		try {
			await onClaim(method);
		} finally {
			inFlight.current = false;
			setClaiming(null);
		}
	};

	const shown: SocialProvider[] = providers.google ? ["google"] : [];
	const isAgent = seat.agentCode !== null;

	return (
		<div
			className={cn(
				"grid grid-cols-1 items-start gap-6 md:grid-cols-2",
				className,
			)}
		>
			<AuthCard>
				<div className="flex flex-col gap-1.5">
					<h1 className="font-display text-h3">Claim your seat</h1>
					<p className="text-subtle text-muted-foreground">
						The method you pick is how you sign in from now on.
					</p>
				</div>
				{error ? <FormAlert message={error} /> : null}

				{shown.length > 0 ? (
					<>
						<div className="flex flex-col gap-2">
							{shown.map((provider) => (
								<Button
									key={provider}
									type="button"
									variant="outline"
									className={cn(authControl, "border-input")}
									aria-disabled={claiming !== null}
									onClick={() => claimWith(provider)}
								>
									<AuthButtonLabel>
										{claiming === provider
											? `Opening ${providerLabel[provider]}…`
											: `Continue with ${providerLabel[provider]}`}
									</AuthButtonLabel>
								</Button>
							))}
						</div>
						<MethodDivider>or with your email</MethodDivider>
					</>
				) : null}

				<div className="flex flex-col gap-2">
					<Button
						type="button"
						className={authControl}
						aria-disabled={claiming !== null}
						aria-describedby="claim-email-note"
						onClick={() => claimWith("email")}
					>
						<AuthButtonLabel>
							{claiming === "email" ? "Signing in…" : "Continue with email"}
						</AuthButtonLabel>
					</Button>
					<p id="claim-email-note" className="text-note text-muted-foreground">
						Next time, sign in with a link or code sent to {seat.email}.
					</p>
				</div>
			</AuthCard>

			<div className="flex flex-col gap-4">
				<section className="flex flex-col gap-4 rounded-md bg-card p-6 shadow-(--ring-default)">
					<h2 className="font-display text-h4">Your seat</h2>
					<dl className="flex flex-col">
						<SeatRow label="Name">{seat.name}</SeatRow>
						{seat.agentCode ? (
							<SeatRow label="Agent code">
								<span className="font-mono text-code">{seat.agentCode}</span>
							</SeatRow>
						) : null}
						<SeatRow label="Email">{seat.email}</SeatRow>
						<SeatRow label="Unit">{unitName}</SeatRow>
					</dl>
					{isAgent ? (
						<p className="text-note text-muted-foreground">
							If this code is wrong, tell your unit manager before you continue.
						</p>
					) : null}
				</section>

				{isAgent ? (
					<section className="flex flex-col gap-3 rounded-md bg-card p-6 shadow-(--ring-default)">
						<h2 className="font-display text-h4">What you can see</h2>
						<ul className="flex flex-col gap-2.5">
							<SeeItem title="Home">
								your challenge: today’s counts and points, and how the team
								stands.
							</SeeItem>
							<SeeItem title="Activity">your counts from past days.</SeeItem>
							<SeeItem title="Production">
								your sales, your promotion and the leaderboard.
							</SeeItem>
						</ul>
					</section>
				) : null}
			</div>
		</div>
	);
}

function SeatRow({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex gap-4 py-2.5 not-last:shadow-(--divider-bottom)">
			<dt className="w-(--detail-label-w) shrink-0 text-subtle text-muted-foreground">
				{label}
			</dt>
			<dd className="min-w-0 text-ui break-words">{children}</dd>
		</div>
	);
}

function SeeItem({ title, children }: { title: string; children: ReactNode }) {
	return (
		<li className="flex items-start gap-2.5">
			<CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
			<span className="text-subtle text-(--text-subtle)">
				<b className="font-semibold">{title}</b>: {children}
			</span>
		</li>
	);
}
