import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { EMAIL_CODE_TTL_SECONDS } from "@/auth/paths";
import { inviteInput } from "@/auth/seat-inputs";
import { FieldMessage, invalidControl } from "@/components/form/field-message";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AuthButtonLabel, AuthCard, authControl, FormAlert } from "./auth-page";

// "482 913" as the email prints it: spaces are dropped, not refused
const code = z
	.string()
	.transform((value) => value.replace(/\s/g, ""))
	.pipe(z.string().min(1, "Enter the code."));
const codeForm = z.object({ email: inviteInput.shape.email, code });

type CodeFormInput = z.input<typeof codeForm>;
type CodeFormOutput = z.output<typeof codeForm>;

export type EmailCodeFormProps = {
	/** from the emailed link or the sign-in page; absent, the form asks for it */
	email?: string;
	/** prefilled from the emailed link; signing in still waits for a tap */
	code?: string;
	/** a sentence from signInErrorSentence, or null */
	error: string | null;
	/** resolves once signed in (and navigated) or refused */
	onSignIn: (values: { email: string; code: string }) => Promise<void>;
	/** true when a new code went out */
	onSendNewCode: (email: string) => Promise<boolean>;
	className?: string;
};

type Resend = "idle" | "sending" | "sent";

export function EmailCodeForm({
	email: emailFromLink,
	code: codeFromLink,
	error,
	onSignIn,
	onSendNewCode,
	className,
}: EmailCodeFormProps) {
	const [resend, setResend] = useState<Resend>("idle");
	const {
		register,
		handleSubmit,
		trigger,
		getValues,
		setValue,
		formState: { errors, isSubmitting },
	} = useForm<CodeFormInput, unknown, CodeFormOutput>({
		resolver: zodResolver(codeForm),
		defaultValues: { email: emailFromLink ?? "", code: codeFromLink ?? "" },
	});

	const signIn = handleSubmit((values) => onSignIn(values));

	const sendNewCode = async () => {
		if (resend === "sending") return;
		if (!emailFromLink && !(await trigger("email", { shouldFocus: true })))
			return;
		setResend("sending");
		const sent = await onSendNewCode(getValues("email").trim()).catch(
			() => false,
		);
		// the old code is dead once a new one goes out
		if (sent) setValue("code", "");
		setResend(sent ? "sent" : "idle");
	};

	const minutes = EMAIL_CODE_TTL_SECONDS / 60;

	return (
		<AuthCard className={className}>
			<div className="flex flex-col gap-1.5">
				<h1 className="font-display text-h3">Check your email</h1>
				<p className="text-subtle text-muted-foreground">
					A sign-in link and a code went to{" "}
					{emailFromLink ? (
						<b className="font-semibold text-foreground">{emailFromLink}</b>
					) : (
						"your email"
					)}
					. Open the link, or enter the code here. It works for {minutes}{" "}
					minutes.
				</p>
			</div>
			{error ? <FormAlert message={error} /> : null}

			<form
				noValidate
				onSubmit={(event) => {
					if (isSubmitting) event.preventDefault();
					else void signIn(event);
				}}
				className="flex flex-col gap-5"
			>
				<FieldGroup className="gap-4">
					{emailFromLink ? null : (
						<Field className="gap-1.5">
							<FieldLabel htmlFor="code-email">Email</FieldLabel>
							<Input
								{...register("email")}
								id="code-email"
								type="email"
								autoComplete="email"
								aria-invalid={errors.email ? true : undefined}
								aria-describedby={errors.email ? "code-email-error" : undefined}
								className={cn(authControl, "px-3", invalidControl)}
							/>
							{errors.email?.message ? (
								<FieldMessage id="code-email-error">
									{errors.email.message}
								</FieldMessage>
							) : null}
						</Field>
					)}
					<Field className="gap-1.5">
						<FieldLabel htmlFor="code-entry">Code</FieldLabel>
						<Input
							{...register("code")}
							id="code-entry"
							inputMode="numeric"
							autoComplete="one-time-code"
							aria-invalid={errors.code ? true : undefined}
							aria-describedby={errors.code ? "code-entry-error" : undefined}
							className={cn(
								authControl,
								"px-3 font-mono tracking-(--text-code-entry-tracking)",
								invalidControl,
							)}
						/>
						{errors.code?.message ? (
							<FieldMessage id="code-entry-error">
								{errors.code.message}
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
							{isSubmitting ? "Signing in…" : "Sign in with code"}
						</AuthButtonLabel>
					</Button>
					<Button
						type="button"
						variant="outline"
						className={cn(authControl, "border-input")}
						aria-disabled={resend === "sending"}
						onClick={sendNewCode}
					>
						<AuthButtonLabel>
							{resend === "sending"
								? "Sending…"
								: resend === "sent"
									? "New code sent"
									: "Send a new code"}
						</AuthButtonLabel>
					</Button>
				</div>
			</form>
		</AuthCard>
	);
}
