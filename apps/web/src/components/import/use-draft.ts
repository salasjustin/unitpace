import { useEffect, useState } from "react";
import type { Draft } from "./draft";
import { clearDraft, loadDraft, saveDraft } from "./draft-store";

export interface DraftState {
	/** null while the first load is still in flight, so the screen shows neither slots-empty nor a draft */
	draft: Draft | null;
	loading: boolean;
	/** false once a write was refused, which is the only thing the screen tells her about the store */
	kept: boolean;
	set: (next: Draft) => void;
	clear: () => void;
}

/** the draft the screen works on, mirrored to indexeddb so a closed tab does not lose it */
export function useDraft(): DraftState {
	const [draft, setDraft] = useState<Draft | null>(null);
	const [loading, setLoading] = useState(true);
	const [kept, setKept] = useState(true);

	useEffect(() => {
		let live = true;
		void loadDraft().then((held) => {
			if (!live) return;
			setDraft(held);
			setLoading(false);
		});
		return () => {
			live = false;
		};
	}, []);

	return {
		draft,
		loading,
		kept,
		set: (next) => {
			setDraft(next);
			// not awaited: her drop must not wait on a disk write, and a refused one only costs her
			// the line above Save that says the draft is not being kept
			void saveDraft(next).then((written) => {
				if (!written) setKept(false);
			});
		},
		clear: () => {
			setDraft(null);
			void clearDraft();
		},
	};
}
