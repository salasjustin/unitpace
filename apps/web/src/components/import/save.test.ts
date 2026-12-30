import { describe, expect, it, vi } from "vitest";
import type { ChoicesSaved } from "@/carrier/import.server";
import { type Draft, stage } from "./draft";
import { agentList, context, file, issued, nap } from "./fixtures";
import { runSave, type SaveCalls } from "./save";

const SAVED: ChoicesSaved = { agentsAdded: 1, plansAdded: 0 };

/** every call answered, each noting the order it went out in */
function calls(over: Partial<SaveCalls> = {}) {
	const order: string[] = [];
	const made: SaveCalls = {
		saveChoices: vi.fn(async () => {
			order.push("choices");
			return SAVED;
		}),
		importAgentList: vi.fn(async () => {
			order.push("AGENT_LIST");
			return {
				ok: true as const,
				snapshotId: "s1",
				coverage: { from: "2026-01-01", to: "2026-09-15" },
				updated: [],
				unknownAgentCodes: [],
			};
		}),
		importNap: vi.fn(async () => {
			order.push("NAP");
			return {
				ok: true as const,
				snapshotId: "s2",
				coverage: { from: "2026-01-01", to: "2026-09-15" },
				applied: { added: [], updated: [], removed: [] },
				frozen: [],
				unknownAgentCodes: [],
				unclaimedProducts: [],
			};
		}),
		importPoliciesIssued: vi.fn(async () => {
			order.push("POLICIES_ISSUED");
			return {
				snapshotId: "s3",
				coverage: { from: "2026-01-01", to: "2026-09-15" },
				stored: 1,
			};
		}),
		...over,
	};
	return { calls: made, order };
}

/** all three staged, with one agent code the roster has no row for and one unclaimed plan */
const threeFiles = (): Draft =>
	stage(
		stage(
			stage(
				null,
				nap({ rows: [{ agentCode: "70200001", agentName: "SANTOS, RIA" }] }),
				file("NAP.xlsx"),
			),
			agentList({ rows: [{ agentCode: "70200001" }] }),
			file("AGENT LIST.xlsx"),
		),
		issued(),
		file("POLICIES.xlsx"),
	);

/** everything the files name is already the app's, so the draft has nothing new to add */
const allHeld = () => context({ agentCodes: ["70200001"], planCodes: ["RLP"] });

describe("runSave", () => {
	it("sends the new agents and plans before any file", async () => {
		const { calls: made, order } = calls();

		await runSave(threeFiles(), context(), made);

		expect(order).toEqual(["choices", "AGENT_LIST", "NAP", "POLICIES_ISSUED"]);
	});

	it("makes no choices call when the files name nothing the app lacks", async () => {
		const { calls: made } = calls();

		const run = await runSave(threeFiles(), allHeld(), made);

		expect(made.saveChoices).not.toHaveBeenCalled();
		expect(run.choices).toBeNull();
		expect(run.complete).toBe(true);
	});

	it("runs the imports in staging order, each awaited before the next", async () => {
		const events: string[] = [];
		const { calls: made } = calls({
			importAgentList: vi.fn(async () => {
				events.push("AGENT_LIST sent");
				// two turns of the microtask queue: a sequence that fired them together would have
				// nap's own start between these two lines
				await Promise.resolve();
				await Promise.resolve();
				events.push("AGENT_LIST answered");
				return {
					ok: true as const,
					snapshotId: "s1",
					coverage: { from: "2026-01-01", to: "2026-09-15" },
					updated: [],
					unknownAgentCodes: [],
				};
			}),
			importNap: vi.fn(async () => {
				events.push("NAP sent");
				return {
					ok: true as const,
					snapshotId: "s2",
					coverage: { from: "2026-01-01", to: "2026-09-15" },
					applied: { added: [], updated: [], removed: [] },
					frozen: [],
					unknownAgentCodes: [],
					unclaimedProducts: [],
				};
			}),
			importPoliciesIssued: vi.fn(async () => {
				events.push("POLICIES_ISSUED sent");
				return {
					snapshotId: "s3",
					coverage: { from: "2026-01-01", to: "2026-09-15" },
					stored: 1,
				};
			}),
		});

		await runSave(threeFiles(), context(), made);

		// the roster pull answers first: nap plans against the seat dates it has just moved
		expect(events).toEqual([
			"AGENT_LIST sent",
			"AGENT_LIST answered",
			"NAP sent",
			"POLICIES_ISSUED sent",
		]);
	});

	it("marks a throwing import unsent and still runs the rest", async () => {
		const { calls: made, order } = calls({
			importNap: vi.fn(async () => {
				order.push("NAP");
				throw new Error("offline");
			}),
		});

		const run = await runSave(threeFiles(), context(), made);

		expect(run.outcomes.map((outcome) => outcome.kind)).toEqual([
			"agent-list",
			"unsent",
			"policies-issued",
		]);
		expect(run.outcomes[1]).toEqual({ kind: "unsent", report: "NAP" });
		expect(order).toEqual(["choices", "AGENT_LIST", "NAP", "POLICIES_ISSUED"]);
		expect(run.complete).toBe(false);
	});

	it("keeps a returned refusal as its own outcome rather than an unsent one", async () => {
		const { calls: made } = calls({
			importNap: vi.fn(async () => ({
				ok: false as const,
				reason: "stale-pull" as const,
				pullDate: "2026-09-08",
				newest: "2026-09-15",
			})),
		});

		const run = await runSave(threeFiles(), context(), made);

		expect(run.outcomes[1]).toEqual({
			kind: "nap",
			result: {
				ok: false,
				reason: "stale-pull",
				pullDate: "2026-09-08",
				newest: "2026-09-15",
			},
		});
		// a refusal is an answer: the endpoint was reached and said no
		expect(run.complete).toBe(true);
	});

	it("attempts no import when the choices call throws", async () => {
		const { calls: made } = calls({
			saveChoices: vi.fn(async () => {
				throw new Error("offline");
			}),
		});

		const run = await runSave(threeFiles(), context(), made);

		expect(made.importNap).not.toHaveBeenCalled();
		expect(made.importAgentList).not.toHaveBeenCalled();
		expect(made.importPoliciesIssued).not.toHaveBeenCalled();
		// nothing was sent, so there is no report to name an unsent outcome after
		expect(run).toEqual({ choices: null, outcomes: [], complete: false });
	});

	it("is complete only once every step has answered", async () => {
		const { calls: made } = calls();

		const run = await runSave(threeFiles(), context(), made);

		expect(run.choices).toEqual(SAVED);
		expect(run.complete).toBe(true);
	});
});
