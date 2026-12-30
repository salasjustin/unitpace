import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { inviteInput } from "@/auth/seat-inputs";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
	AuthButtonLabel,
	AuthCard,
	authControl,
	FormAlert,
	MethodDivider,
} from "./auth-page";

export type SocialProvider = "google";
export type ProviderOptions = Record<SocialProvider, boolean>;

export const providerLabel: Record<SocialProvider, string> = {
	google: "Google",
};

const emailForm = z.object({ email: inviteInput.shape.email });

export type SignInFormProps = {
	/** which provider buttons show; a provider without credentials has none */
	providers: ProviderOptions;
	/** a sentence from signInErrorSentence, or null */
	error: string | null;
	/** resolves when the provider redirect failed; success leaves the page */
	onSocial: (provider: SocialProvider) => Promise<void>;
	/** resolves after the code is sent (and the route has moved on) or refused */
	onSendCode: (email: string) => Promise<void>;
	className?: string;
};

export function SignInForm({
	providers,
	error,
	onSocial,
	onSendCode,
	className,
}: SignInFormProps) {
	const [opening, setOpening] = useState<SocialProvider | null>(null);
	const {
		register,
		handleSubmit,
		formState: { errors, isSubmitting },
	} = useForm({
		resolver: zodResolver(emailForm),
		defaultValues: { email: "" },
	});

	const openProvider = async (provider: SocialProvider) => {
		if (opening) return;
		setOpening(provider);
		try {
			await onSocial(provider);
		} finally {
			setOpening(null);
		}
	};

	const sendCode = handleSubmit(async ({ email }) => {
		await onSendCode(email);
	});

	const shown: SocialProvider[] = providers.google ? ["google"] : [];

	return (
		<AuthCard className={className}>
			<h1 className="font-display text-h3">Sign in</h1>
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
								aria-disabled={opening === provider}
								onClick={() => openProvider(provider)}
							>
								<AuthButtonLabel>
									{opening === provider
										? `Opening ${providerLabel[provider]}…`
										: `Continue with ${providerLabel[provider]}`}
								</AuthButtonLabel>
							</Button>
						))}
					</div>
					<MethodDivider>or with your email</MethodDivider>
				</>
			) : null}

			<form
				noValidate
				onSubmit={(event) => {
					if (isSubmitting) event.preventDefault();
					else void sendCode(event);
				}}
				className="flex flex-col gap-5"
			>
				<FieldGroup className="gap-4">
					<Field className="gap-1.5">
						<FieldLabel htmlFor="sign-in-email">Email</FieldLabel>
						<Input
							{...register("email")}
							id="sign-in-email"
							type="email"
							autoComplete="email"
							placeholder="you@example.com"
							aria-invalid={errors.email ? true : undefined}
							aria-describedby={
								errors.email ? "sign-in-email-error" : undefined
							}
							className={cn(authControl, "px-3", invalidControl)}
						/>
						{errors.email?.message ? (
							<FieldMessage id="sign-in-email-error">
								{errors.email.message}
							</FieldMessage>
						) : null}
					</Field>
				</FieldGroup>
				<div className="flex flex-col gap-2">
					<Button
						type="submit"
						className={authControl}
						aria-disabled={isSubmitting}
					>
						<AuthButtonLabel>
							{isSubmitting ? "Sending…" : "Email me a sign-in link"}
						</AuthButtonLabel>
					</Button>
					<p className="text-note text-muted-foreground">
						The email has a link and a code. Use either one.
					</p>
				</div>
			</form>
		</AuthCard>
	);
}
