// node's runtime has no indexeddb and neither does jsdom, so the store runs against a fake one
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stage } from "./draft";
import { clearDraft, loadDraft, saveDraft } from "./draft-store";
import { agentList, file, issued, nap } from "./fixtures";

beforeEach(async () => {
	await clearDraft();
});

/** all three staged, several rows each */
const full = () =>
	stage(
		stage(
			stage(
				null,
				nap({
					rows: [
						{ policyNumber: "10000001", agentCode: "70200001" },
						{ policyNumber: "10000015", agentCode: "70200002" },
					],
				}),
				file(),
			),
			agentList({
				rows: [
					{ agentCode: "70200001" },
					{ agentCode: "70200003", dateTerminated: "2026-04-30" },
				],
			}),
			file(),
		),
		issued({ rows: [{ policyNumber: "10000001" }] }),
		file(),
	);

describe("the draft store", () => {
	it("reads as no draft before anything is staged", async () => {
		await expect(loadDraft()).resolves.toBeNull();
	});

	it("round-trips a draft unchanged, rows included", async () => {
		const draft = full();

		await expect(saveDraft(draft)).resolves.toBe(true);
		await expect(loadDraft()).resolves.toEqual(draft);
	});

	it("keeps one draft: importing again overwrites it", async () => {
		await saveDraft(full());
		const second = stage(
			null,
			nap({ rows: [{ policyNumber: "10000018" }] }),
			file(),
		);
		await saveDraft(second);

		await expect(loadDraft()).resolves.toEqual(second);
	});

	it("leaves no draft behind when it is cleared", async () => {
		await saveDraft(full());
		await clearDraft();

		await expect(loadDraft()).resolves.toBeNull();
	});
});

describe("a browser that refuses indexeddb", () => {
	it("reads as no draft and reports the refused save, rather than throwing", async () => {
		// the store opens its database on first use, so the refusal has to be in place before a
		// module that has already opened one caches it — this test gets its own instance
		vi.resetModules();
		const open = vi.spyOn(indexedDB, "open").mockImplementation(() => {
			throw new DOMException("site data is blocked", "SecurityError");
		});
		try {
			const store = await import("./draft-store");

			await expect(store.loadDraft()).resolves.toBeNull();
			await expect(store.saveDraft(full())).resolves.toBe(false);
			await expect(store.clearDraft()).resolves.toBeUndefined();
		} finally {
			open.mockRestore();
		}
	});
});
