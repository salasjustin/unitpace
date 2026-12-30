import { zodResolver } from "@hookform/resolvers/zod";
import { useLayoutEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type * as z from "zod";
import { recruitSignUpInput } from "@/auth/recruit-inputs";
import {
	AuthButtonLabel,
	AuthCard,
	authControl,
	FormAlert,
} from "@/components/auth/auth-page";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { RecruitFormFields } from "@/recruit/join-link";

/** what a sign-up answers; a request that could not be made at all rejects instead */
export type JoinOutcome =
	| { ok: true }
	| {
			ok: false;
			reason: "already_signed_up" | "unknown_agent" | "unavailable";
	  };

export interface JoinLandingProps {
	inviterName: string;
	unitName: string;
	/** the form's three fields only: the link the page was opened on decides who invited them */
	onSignUp: (fields: RecruitFormFields) => Promise<JoinOutcome>;
	className?: string;
}

const joinForm = recruitSignUpInput.pick({
	name: true,
	email: true,
	facebook: true,
});
type JoinFormInput = z.input<typeof joinForm>;
type JoinFormOutput = z.output<typeof joinForm>;

type Step = "invitation" | "form" | "sent";
/** where focus goes when a step is reached by a press, so the press never leaves it on nothing */
type Arrival = "name" | "email" | "sent";

const refusals = {
	unknown_agent:
		"This link no longer works. Ask whoever sent it for a new one.",
	unavailable: "Sign-up didn't work. Wait a minute and try again.",
	failed: "Sign-up didn't work. Try again.",
} as const;
type Refusal = keyof typeof refusals;

const TAKEN =
	"This email has already signed up. We’ve sent you the link to where you are again.";

/**
 * an agent's join link, opened: the invitation, then the sign-up form, then *Check your email*.
 * one screen whose step changes in place, so going back from the last keeps what was typed
 */
export function JoinLanding({
	inviterName,
	unitName,
	onSignUp,
	className,
}: JoinLandingProps) {
	const [step, setStep] = useState<Step>("invitation");
	const [arrival, setArrival] = useState<Arrival | null>(null);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const [sentTo, setSentTo] = useState("");
	const sentHeading = useRef<HTMLHeadingElement>(null);
	const {
		register,
		handleSubmit,
		setError,
		setFocus,
		formState: { errors, isSubmitting },
	} = useForm<JoinFormInput, unknown, JoinFormOutput>({
		resolver: zodResolver(joinForm),
		defaultValues: { name: "", email: "", facebook: "" },
	});

	// in the commit, not a task after it: a passive effect leaves the new step on screen with focus on body
	useLayoutEffect(() => {
		if (arrival === "sent") sentHeading.current?.focus();
		else if (arrival !== null) setFocus(arrival);
	}, [arrival, setFocus]);

	const arrive = (next: Step, focus: Arrival) => {
		setStep(next);
		setArrival(focus);
	};

	const signUp = handleSubmit(async (fields) => {
		setRefusal(null);
		const outcome = await onSignUp(fields).catch(() => null);
		if (outcome === null) return setRefusal("failed");
		if (outcome.ok) {
			setSentTo(fields.email);
			return arrive("sent", "sent");
		}
		if (outcome.reason === "already_signed_up")
			// cleared by the resolver's next pass once the address is edited
			return setError(
				"email",
				{ type: "taken", message: TAKEN },
				{ shouldFocus: true },
			);
		setRefusal(outcome.reason);
	});

	if (step === "invitation")
		return (
			<AuthCard className={cn("gap-7", className)}>
				<div className="flex flex-col gap-1.5">
					<h1 className="font-display text-h3">
						{inviterName} invited you to become a Pru Life UK agent
					</h1>
					<p className="text-subtle text-(--text-subtle)">
						{unitName} is {firstName(inviterName)}’s unit. Sign up with your
						name and email, and we’ll take you through it one step at a time.
					</p>
				</div>
				<Button
					className={authControl}
					onClick={() => arrive("form", "name")}
					type="button"
				>
					<AuthButtonLabel>Start</AuthButtonLabel>
				</Button>
			</AuthCard>
		);

	if (step === "sent")
		return (
			<AuthCard className={cn("gap-7", className)}>
				<div className="flex flex-col gap-1.5">
					<h1
						className="font-display text-h3 outline-none"
						ref={sentHeading}
						tabIndex={-1}
					>
						Check your email
					</h1>
					<p className="text-subtle text-(--text-subtle)">
						We sent a link to{" "}
						<b className="font-semibold text-foreground">{sentTo}</b>. Open it
						to see your next step.
					</p>
				</div>
				<button
					className="flex min-h-11 items-center self-start rounded-md text-ui font-medium text-foreground outline-none hover:text-(--slate-600) focus-visible:shadow-(--ring-focus)"
					onClick={() => arrive("form", "email")}
					type="button"
				>
					Wrong email? Change it
				</button>
			</AuthCard>
		);

	const taken = errors.email?.type === "taken";
	return (
		<AuthCard className={cn("gap-7", className)}>
			<div className="flex flex-col gap-1.5">
				<h1 className="font-display text-h3">Sign up</h1>
				<p className="text-subtle text-(--text-subtle)">
					Invited by {inviterName}
				</p>
			</div>
			{refusal === null ? null : <FormAlert message={refusals[refusal]} />}
			<form
				className="flex flex-col gap-7"
				noValidate
				onSubmit={(event) => {
					if (isSubmitting) event.preventDefault();
					else void signUp(event);
				}}
			>
				<FieldGroup className="gap-4">
					<Field className="gap-1.5">
						<FieldLabel htmlFor="join-name">Full name</FieldLabel>
						<Input
							{...register("name")}
							aria-describedby={errors.name ? "join-name-error" : undefined}
							aria-invalid={errors.name ? true : undefined}
							autoComplete="name"
							className={cn(authControl, "px-3", invalidControl)}
							id="join-name"
						/>
						{errors.name?.message ? (
							<FieldMessage id="join-name-error">
								{errors.name.message}
							</FieldMessage>
						) : null}
					</Field>
					<Field className="gap-1.5">
						<FieldLabel htmlFor="join-email">Email</FieldLabel>
						<Input
							{...register("email")}
							aria-describedby={errors.email ? "join-email-error" : undefined}
							// taken is no mistake in the address: it is told, not marked invalid
							aria-invalid={errors.email && !taken ? true : undefined}
							autoComplete="email"
							className={cn(
								authControl,
								"px-3",
								invalidControl,
								taken && "border-short",
							)}
							id="join-email"
							placeholder="you@example.com"
							type="email"
						/>
						{errors.email?.message ? (
							taken ? (
								<p
									className="text-note font-medium text-short"
									id="join-email-error"
								>
									{errors.email.message}
								</p>
							) : (
								<FieldMessage id="join-email-error">
									{errors.email.message}
								</FieldMessage>
							)
						) : null}
					</Field>
					<Field className="gap-1.5">
						<FieldLabel htmlFor="join-facebook">
							<span>
								Facebook profile{" "}
								<span className="font-regular text-muted-foreground">
									(optional)
								</span>
							</span>
						</FieldLabel>
						<Input
							{...register("facebook")}
							aria-describedby={
								errors.facebook
									? "join-facebook-hint join-facebook-error"
									: "join-facebook-hint"
							}
							aria-invalid={errors.facebook ? true : undefined}
							className={cn(authControl, "px-3", invalidControl)}
							id="join-facebook"
							placeholder="facebook.com/yourname"
							type="url"
						/>
						<p
							className="text-note text-muted-foreground"
							id="join-facebook-hint"
						>
							The unit keeps recruits updated there.
						</p>
						{errors.facebook?.message ? (
							<FieldMessage id="join-facebook-error">
								{errors.facebook.message}
							</FieldMessage>
						) : null}
					</Field>
				</FieldGroup>
				<Button
					aria-disabled={isSubmitting}
					className={authControl}
					type="submit"
				>
					<AuthButtonLabel>
						{isSubmitting ? "Signing up…" : "Sign up"}
					</AuthButtonLabel>
				</Button>
			</form>
		</AuthCard>
	);
}

/** what the invitation calls the inviter among friends: the first word of the name the seat carries */
function firstName(name: string): string {
	return name.trim().split(/\s+/)[0] ?? name;
}
