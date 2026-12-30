import {
	createFileRoute,
	useLoaderData,
	useRouter,
} from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { authClient } from "@/auth/client";
import { SIGN_IN_PATH } from "@/auth/paths";
import {
	type AgentDetailsValues,
	AgentProfileScreen,
	type SaveDetailsOutcome,
} from "@/components/agent/agent-profile";
import type { SavePhotoOutcome } from "@/components/agent/profile-photo";
import { profileRowsFor } from "@/components/app-shell/nav";
import { saveMyPhoto } from "@/photo/photo.functions";
import { PHOTO_FIELD } from "@/photo/photo-inputs";
import type { LinkableProvider } from "@/profile/agent-profile.server";
import { getAgentProfile } from "@/profile/profile.functions";
import { screenTitle } from "../-page-title";
import { renderLink } from "../-render-link";
import { whileSignedIn } from "../-signed-in";

/** where the provider sends the seat back: the screen they pressed Connect on */
const PROFILE_PATH = "/agent/profile";

export const Route = createFileRoute("/agent/profile")({
	head: () => ({ meta: [{ title: screenTitle("profile") }] }),
	loader: () => getAgentProfile(),
	component: ProfilePage,
});

// the shell is the /agent layout's; the screen's root carries no outer margin
function ProfilePage() {
	const { seat } = Route.useRouteContext();
	const { profile, today } = Route.useLoaderData();
	const { view } = useLoaderData({ from: "/agent" });
	const router = useRouter();
	const savePhoto = useServerFn(saveMyPhoto);

	// each write goes through better auth's client rather than a server fn: a direct write to the
	// user row would leave better auth's own copy of the session stale. a write that landed
	// resolves only after `invalidate`, so the screen's confirmation and what the re-read draws —
	// the header's name among it, which comes from the layout's context and not from the loader —
	// arrive together
	const onSaveDetails = async (
		values: AgentDetailsValues,
	): Promise<SaveDetailsOutcome> => {
		// name and mobile alone: role, status and agentCode are `input: false`, and a body
		// reaching for one is refused whole. an emptied box sends "", which the read maps back
		const saved = await authClient.updateUser({
			name: values.displayName,
			mobile: values.mobile ?? "",
		});
		if (saved.error) return { ok: false, reason: "forbidden" };
		await router.invalidate();
		return { ok: true };
	};

	const onConnect = async (provider: LinkableProvider): Promise<void> => {
		const linked = await authClient.linkSocial({
			provider,
			callbackURL: PROFILE_PATH,
		});
		// the browser leaves for the provider on success, so an error is the hand-off never
		// happening — no refusal to name, and the screen says its own try-again sentence
		if (linked.error) throw new Error(linked.error.code ?? "link failed");
	};

	const onDisconnect = async (provider: LinkableProvider): Promise<void> => {
		// unlink selects the local account row by id, not by provider, so the row is read first
		const accounts = await authClient.listAccounts();
		if (accounts.error) throw new Error(accounts.error.code ?? "unlink failed");
		const account = accounts.data.find((row) => row.providerId === provider);
		if (account) {
			const removed = await authClient.unlinkAccount({
				accountId: account.id,
			});
			// no refusal to name: allowUnlinkingAll lets the last row go, and the emailed code
			// still signs the seat in, so any error left is a failure the screen retries
			if (removed.error) throw new Error(removed.error.code ?? "unlink failed");
		}
		// no row means a second tab already removed it: the seat's intent holds, and the
		// invalidate redraws the row as Not connected either way
		await router.invalidate();
	};

	// the shell's avatar reads the seat off the layout's context, so the invalidate redraws it too
	const onSavePhoto = async (file: File): Promise<SavePhotoOutcome> => {
		const form = new FormData();
		form.set(PHOTO_FIELD, file);
		const saved = await whileSignedIn(savePhoto({ data: form }));
		if (!saved.ok) return { ok: false, reason: saved.reason };
		await router.invalidate();
		return { ok: true };
	};

	const onSignOut = async () => {
		await authClient.signOut();
		await router.navigate({ to: SIGN_IN_PATH });
	};

	return (
		<AgentProfileScreen
			onConnect={onConnect}
			onDisconnect={onDisconnect}
			onSaveDetails={onSaveDetails}
			onSavePhoto={onSavePhoto}
			onSignOut={onSignOut}
			profile={profile}
			profileRows={profileRowsFor(view, seat.role)}
			renderLink={renderLink}
			seat={seat}
			today={today}
		/>
	);
}
