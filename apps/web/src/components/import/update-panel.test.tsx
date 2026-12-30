// @vitest-environment jsdom
// node's runtime has no indexeddb and neither does jsdom, so the draft store runs against a fake one
import "fake-indexeddb/auto";
import "@/testing/dom";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChoicesSaved } from "@/carrier/import.server";
import { type Draft, stage } from "./draft";
import { clearDraft, loadDraft, saveDraft } from "./draft-store";
import { agentList, context, file, issued, nap } from "./fixtures";
import {
	COVERAGE_DIFFERS_HEADING,
	coverageLabel,
	coverageOverlapNote,
	keptSinceLabel,
	pairNeedsBothFiles,
	REPORT_NAME,
	SLOTS_TAIL,
	saveNeedsFiles,
} from "./format";
import type { SaveCalls } from "./save";
import { UpdatePanel, type UpdatePanelProps } from "./update-panel";

// the toast is asserted against the module, not the dom: a Toaster mounted here would be a second
// component under test, and the panel raises the toast whether or not one is on screen
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const toasted = vi.mocked(toast.success);

const STAGED_AT = "2026-09-15T10:42:00.000Z";
const SAVED: ChoicesSaved = { agentsAdded: 1, plansAdded: 0 };

const COVERAGE = { from: "2026-01-01", to: "2026-09-15" };

/** a workbook the fake reader never opens: only its name and size reach the screen */
const workbook = (name: string, bytes = 2048) =>
	new File(["x".repeat(bytes)], name);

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
				coverage: COVERAGE,
				updated: [],
				unknownAgentCodes: [],
			};
		}),
		importNap: vi.fn(async () => {
			order.push("NAP");
			return {
				ok: true as const,
				snapshotId: "s2",
				coverage: COVERAGE,
				applied: { added: ["10000001"], updated: [], removed: [] },
				frozen: [],
				unknownAgentCodes: [],
				unclaimedProducts: [],
			};
		}),
		importPoliciesIssued: vi.fn(async () => {
			order.push("POLICIES_ISSUED");
			return { snapshotId: "s3", coverage: COVERAGE, stored: 1 };
		}),
		...over,
	};
	return { calls: made, order };
}

function renderPanel(over: Partial<UpdatePanelProps> = {}) {
	const props: UpdatePanelProps = {
		context: context(),
		onRead: vi.fn(async () => nap()),
		calls: calls().calls,
		onOpenTeam: vi.fn(),
		onAddPlan: vi.fn(),
		...over,
	};
	return { ...props, ...render(<UpdatePanel {...props} />) };
}

/** one report's whole row, frame included: the slot its name heads */
function slotFor(report: string) {
	return screen.getByText(report).closest('[data-slot="item"]') as HTMLElement;
}

/** the drop the browser makes when she lets go of a workbook over one slot's frame */
function dropOn(report: string, dropped: File) {
	fireEvent.drop(slotFor(report), {
		dataTransfer: {
			files: [dropped],
			items: [{ kind: "file", type: dropped.type, getAsFile: () => dropped }],
			types: ["Files"],
		},
	});
}

/** all three staged: two agent codes and one plan code the app does not hold */
const threeFiles = (): Draft =>
	stage(
		stage(
			stage(null, nap(), file("NAP.xlsx", 62_000), STAGED_AT),
			agentList(),
			file("AGENT LIST.xlsx", 8_000),
		),
		issued(),
		file("POLICIES.xlsx", 4_000),
	);

/** one file in: the other two slots stay open behind it, and one of them is refusing Save */
const oneFile = (): Draft =>
	stage(null, nap(), file("NAP.xlsx", 62_000), STAGED_AT);

/** the cross-check's pair, pulled over one window and agreeing about the policy they both carry */
const cleanPair = (): Draft =>
	stage(oneFile(), issued(), file("POLICIES.xlsx", 4_000));

const seed = (draft: Draft) => saveDraft(draft);

beforeEach(async () => {
	await clearDraft();
	toasted.mockClear();
});

describe("the empty screen", () => {
	it("offers the three slots, and nothing to press but the file in each", async () => {
		renderPanel();

		for (const report of ["Agent List", "NAP", "Policies Issued"])
			expect(await screen.findByText(report)).toBeInTheDocument();
		expect(
			screen.getAllByRole("button", { name: /^Choose file for / }),
		).toHaveLength(3);
		expect(
			screen.queryByRole("button", { name: "Import" }),
		).not.toBeInTheDocument();
	});

	it("dates each slot's last upload, and says nothing under a report never uploaded", async () => {
		renderPanel({
			context: context({
				lastUploaded: { NAP: "2026-11-28", AGENT_LIST: "2026-11-21" },
			}),
		});
		await screen.findByText("NAP");

		expect(
			within(slotFor("NAP")).getByText("Last uploaded 28 Nov 2026"),
		).toBeVisible();
		expect(
			within(slotFor("Agent List")).getByText("Last uploaded 21 Nov 2026"),
		).toBeVisible();
		expect(
			within(slotFor("Policies Issued")).queryByText(/Last uploaded/),
		).toBeNull();
	});

	it("explains none of the three reports, and keeps the rule above them", async () => {
		renderPanel();
		await screen.findByText("NAP");

		// she exports these three herself every week; a slot is its name and the row that takes a file
		for (const slot of document.querySelectorAll('[data-slot="item"]'))
			expect(slot.querySelector('[data-slot="item-description"]')).toBeNull();
		// the line above the three is a rule about the screen, not an explanation of a report
		expect(screen.getByText(SLOTS_TAIL)).toBeInTheDocument();
	});

	it("marks the slot a file is over, and unmarks it when the file leaves again", async () => {
		renderPanel();
		await screen.findByText("NAP");
		const slot = slotFor("NAP");
		const dragged = {
			dataTransfer: {
				files: [],
				items: [{ kind: "file", type: "" }],
				types: ["Files"],
			},
		};

		fireEvent.dragEnter(slot, dragged);
		await waitFor(() => expect(slot).toHaveClass("border-foreground"));

		// the enter/leave counting is the whole reason the hook is here: a child crossed under the
		// pointer must not read as the file having left the slot
		fireEvent.dragLeave(slot, dragged);
		await waitFor(() => expect(slot).not.toHaveClass("border-foreground"));
	});

	it("reads and stages a file dropped on its own slot, with no press in between", async () => {
		renderPanel({ onRead: vi.fn(async () => nap()) });
		await screen.findByText("NAP");

		dropOn("NAP", workbook("NAP 15 Sep.xlsx"));

		// the draft's own line is the review: it appears because the read landed
		expect(
			await screen.findByText(/^Kept in this browser since/),
		).toBeInTheDocument();
		expect(screen.getByText("NAP 15 Sep.xlsx")).toBeInTheDocument();
		expect(screen.getByText("2 KB")).toBeInTheDocument();
	});

	it("names the report a file dropped on the wrong slot belongs to, and moves it there", async () => {
		renderPanel({ onRead: vi.fn(async () => nap()) });
		await screen.findByText("Agent List");

		dropOn("Agent List", workbook("NAP 15 Sep.xlsx"));

		// heading and message under one role=alert: the whole refusal is announced, not half of it
		const refused = await within(slotFor("Agent List")).findByRole("alert");
		expect(
			within(refused).getByText("Wrong report for this slot"),
		).toBeInTheDocument();
		expect(refused).toHaveTextContent(
			"NAP 15 Sep.xlsx is NAP, not Agent List. Nothing was sent.",
		);

		await userEvent.click(
			within(refused).getByRole("button", {
				name: "Put it in the NAP slot",
			}),
		);

		expect(await screen.findByText("NAP 15 Sep.xlsx")).toBeInTheDocument();
		expect(screen.queryByText(/not Agent List/)).not.toBeInTheDocument();
	});

	it("says what it could not do with a file that will not open", async () => {
		renderPanel({
			onRead: vi.fn(async () => {
				throw new Error("not a workbook");
			}),
		});
		await screen.findByText("NAP");

		dropOn("NAP", workbook("NAP 15 Sep.xlsx"));

		const refused = await within(slotFor("NAP")).findByRole("alert");
		expect(
			within(refused).getByText("NAP 15 Sep.xlsx could not be opened"),
		).toBeInTheDocument();
		expect(refused).toHaveTextContent(/This is not an .xlsx workbook/);
		// nothing to move a file to: the only way on from here is another file
		expect(within(refused).queryByRole("button")).toBeNull();
	});
});

describe("the held draft", () => {
	it("names the files she staged, what each covers, and how many rows it carries", async () => {
		await seed(threeFiles());
		renderPanel();

		expect(
			await screen.findByText(keptSinceLabel(STAGED_AT)),
		).toBeInTheDocument();
		expect(screen.getByText("NAP.xlsx")).toBeInTheDocument();
		expect(screen.getByText("AGENT LIST.xlsx")).toBeInTheDocument();
		expect(screen.getByText("61 KB")).toBeInTheDocument();
		// the window each file covers is what she is checking before she presses Save
		expect(
			screen.getByText(coverageLabel({ from: "2020-11-05", to: "2026-09-15" })),
		).toBeInTheDocument();
		expect(
			screen.getAllByText(
				coverageLabel({ from: "2026-01-01", to: "2026-09-15" }),
			),
		).toHaveLength(2);
		// the row count moved onto the staged file, which is where she reads it now
		expect(screen.getAllByText("1 row")).toHaveLength(3);
	});

	it("shows the same strips a restored draft showed before the tab closed", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(screen.getByText("What Save will add")).toBeInTheDocument();
		expect(
			screen.getByText("2 agents will be added to Team"),
		).toBeInTheDocument();
		expect(
			screen.getByText("1 product will be added to Plans"),
		).toBeInTheDocument();
		// nothing asks her anything, so nothing on the screen is a tick
		expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
	});

	it("raises no strip while the app already holds every code the files name", async () => {
		await seed(threeFiles());
		renderPanel({
			context: context({
				agentCodes: ["70180023", "70106990"],
				planCodes: ["RLP"],
			}),
		});
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(screen.queryByText("What Save will add")).not.toBeInTheDocument();
	});

	it("lists the agents it will add, and closes without changing the draft", async () => {
		const held = threeFiles();
		await seed(held);
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(
			screen.getByRole("button", { name: "2 agents will be added to Team" }),
		);

		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText("VILLAMOR, KARINA")).toBeInTheDocument();
		expect(within(dialog).getByText("LAZARO, RENATO")).toBeInTheDocument();
		expect(
			within(dialog).getByText("Read from AGENT LIST.xlsx and NAP.xlsx"),
		).toBeInTheDocument();

		await userEvent.click(
			within(dialog).getAllByRole("button", {
				name: "Close",
			})[0] as HTMLElement,
		);

		expect(await loadDraft()).toEqual(held);
	});

	it("lists the products it will add, and closes without changing the draft", async () => {
		const held = threeFiles();
		await seed(held);
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(
			screen.getByRole("button", { name: "1 product will be added to Plans" }),
		);

		const dialog = await screen.findByRole("dialog");
		expect(
			within(dialog).getByText("PRULINK ASSURANCE ACCOUNT PLUS"),
		).toBeInTheDocument();
		expect(within(dialog).getByText("RLP")).toBeInTheDocument();

		await userEvent.click(
			within(dialog).getAllByRole("button", {
				name: "Close",
			})[0] as HTMLElement,
		);

		expect(await loadDraft()).toEqual(held);
	});

	it("takes one report off the draft and leaves the other two alone", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(
			screen.getByRole("button", { name: "Take the NAP file back off" }),
		);

		await waitFor(async () =>
			expect(Object.keys((await loadDraft())?.staged ?? {}).sort()).toEqual([
				"AGENT_LIST",
				"POLICIES_ISSUED",
			]),
		);
		expect(screen.queryByText("NAP.xlsx")).not.toBeInTheDocument();
		expect(screen.getByText("AGENT LIST.xlsx")).toBeInTheDocument();
	});

	it("opens the date cross-check on the two files that disagree", async () => {
		const draft = stage(
			stage(
				null,
				nap({
					rows: [{ policyNumber: "10000015", transactionDate: "2026-09-04" }],
				}),
				file("NAP.xlsx"),
				STAGED_AT,
			),
			issued({
				rows: [{ policyNumber: "10000015", firstIssueDate: "2026-09-06" }],
			}),
			file("POLICIES.xlsx"),
		);
		await seed(draft);
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(screen.getByText("Worth a look")).toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", {
				name: "The two files date 1 policy differently",
			}),
		);

		const dialog = await screen.findByRole("dialog");
		expect(
			within(dialog).getByText("The two files disagree about 1 policy"),
		).toBeInTheDocument();
		expect(within(dialog).getByText("10000015")).toBeInTheDocument();
	});

	it("keeps the other two slots open behind the one file she has staged", async () => {
		await seed(oneFile());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(
			screen.getAllByRole("button", { name: /^Choose file for / }),
		).toHaveLength(2);
		expect(
			screen.getByRole("button", { name: "Choose file for Agent List" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Choose file for Policies Issued" }),
		).toBeInTheDocument();
		expect(screen.getByText("NAP.xlsx")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Take the NAP file back off" }),
		).toBeInTheDocument();
	});

	it("reads a staged file on its own slot, and draws that file nowhere else", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		const slot = slotFor("NAP");
		expect(within(slot).getByText("NAP.xlsx")).toBeInTheDocument();
		expect(within(slot).getByText("61 KB")).toBeInTheDocument();
		// spelled out rather than taken from the helper: the range's own mark is what the slot reads
		expect(within(slot).getByText("1 Jan – 15 Sep 2026")).toBeInTheDocument();
		expect(within(slot).getByText("1 row")).toBeInTheDocument();
		// the draft's own file list is gone: one row per file, and that row is the slot
		expect(screen.getAllByText("NAP.xlsx")).toHaveLength(1);
	});

	it("fills the slot from the read alone, whatever the draft holds beside it", async () => {
		// `loadDraft` casts what indexeddb hands back, so a draft persisted by an earlier build can
		// carry a read with no file. Save sends that read either way — the slot may not read empty
		await seed({ ...oneFile(), files: {} });
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(
			screen.getByRole("button", { name: "Take the NAP file back off" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Choose file for NAP" }),
		).not.toBeInTheDocument();
		expect(screen.getByText("1 row")).toBeInTheDocument();
	});

	it("stages a second file dropped on another slot, with no press in between", async () => {
		await seed(oneFile());
		renderPanel({ onRead: vi.fn(async () => agentList()) });
		await screen.findByText(keptSinceLabel(STAGED_AT));

		dropOn("Agent List", workbook("AGENT LIST.xlsx"));

		expect(await screen.findByText("AGENT LIST.xlsx")).toBeInTheDocument();
		expect(screen.getByText("NAP.xlsx")).toBeInTheDocument();
		await waitFor(async () =>
			expect(Object.keys((await loadDraft())?.staged ?? {}).sort()).toEqual([
				"AGENT_LIST",
				"NAP",
			]),
		);
	});

	it("replaces the file a slot is already holding when a second lands on it", async () => {
		await seed(oneFile());
		renderPanel({ onRead: vi.fn(async () => nap()) });
		await screen.findByText("NAP.xlsx");

		dropOn("NAP", workbook("NAP 22 Sep.xlsx"));

		expect(await screen.findByText("NAP 22 Sep.xlsx")).toBeInTheDocument();
		expect(screen.queryByText("NAP.xlsx")).not.toBeInTheDocument();
		// the same draft, not a second one: the line it was started on is untouched
		expect(screen.getByText(keptSinceLabel(STAGED_AT))).toBeInTheDocument();
	});
});

describe("the missing half of the pair", () => {
	/** the other direction of the same refusal: policies issued with nothing to check it against */
	const issuedOnly = (): Draft =>
		stage(null, issued(), file("POLICIES.xlsx", 4_000), STAGED_AT);

	/** the agent list has no half to be missing — it is checked against nothing */
	const rosterOnly = (): Draft =>
		stage(null, agentList(), file("AGENT LIST.xlsx", 8_000), STAGED_AT);

	it("refuses the Policies Issued slot while NAP is staged on its own", async () => {
		await seed(oneFile());
		renderPanel();

		const message = await screen.findByText(
			pairNeedsBothFiles("POLICIES_ISSUED"),
		);
		// the empty slot's own message, and the press that fills it points at it
		expect(slotFor("Policies Issued")).toContainElement(message);
		expect(
			screen.getByRole("button", { name: "Choose file for Policies Issued" }),
		).toHaveAttribute("aria-describedby", message.id);
	});

	it("refuses the NAP slot while Policies Issued is staged on its own", async () => {
		await seed(issuedOnly());
		renderPanel();

		const message = await screen.findByText(pairNeedsBothFiles("NAP"));
		expect(slotFor("NAP")).toContainElement(message);
	});

	it("holds Save while a slot is refusing, and names the file at the press", async () => {
		await seed(oneFile());
		const made = calls();
		renderPanel({ calls: made.calls });
		await screen.findByText(pairNeedsBothFiles("POLICIES_ISSUED"));
		const press = screen.getByRole("button", { name: "Save" });

		expect(press).toHaveAttribute("aria-disabled", "true");
		expect(
			screen.getByText(saveNeedsFiles(["POLICIES_ISSUED"])),
		).toBeInTheDocument();

		await userEvent.click(press);

		expect(made.calls.saveChoices).not.toHaveBeenCalled();
	});

	it("still takes a file into the slot it is refusing, and the refusal goes with it", async () => {
		await seed(oneFile());
		renderPanel({ onRead: vi.fn(async () => issued()) });
		await screen.findByText(pairNeedsBothFiles("POLICIES_ISSUED"));

		dropOn("Policies Issued", workbook("POLICIES 15 Sep.xlsx"));

		expect(await screen.findByText("POLICIES 15 Sep.xlsx")).toBeInTheDocument();
		expect(
			screen.queryByText(pairNeedsBothFiles("POLICIES_ISSUED")),
		).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute(
			"aria-disabled",
			"false",
		);
	});

	it("refuses neither slot once both halves are staged", async () => {
		await seed(cleanPair());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(
			screen.queryByText(pairNeedsBothFiles("POLICIES_ISSUED")),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText(pairNeedsBothFiles("NAP")),
		).not.toBeInTheDocument();
	});

	it("refuses nothing for the agent list alone, and lets Save go", async () => {
		await seed(rosterOnly());
		const made = calls();
		renderPanel({ calls: made.calls });
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(
			screen.queryByText(pairNeedsBothFiles("POLICIES_ISSUED")),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText(pairNeedsBothFiles("NAP")),
		).not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(made.calls.importAgentList).toHaveBeenCalled());
	});
});

describe("Worth a look", () => {
	/** the pair, pulled over two windows: a note to read, and nothing refusing Save */
	const spreadPair = (): Draft =>
		stage(
			oneFile(),
			issued({ coverage: { from: "2026-02-01", to: "2026-09-11" } }),
			file("POLICIES.xlsx", 4_000),
		);

	it("names the span the files share when they cover different dates", async () => {
		await seed(spreadPair());
		renderPanel();

		expect(
			await screen.findByText(COVERAGE_DIFFERS_HEADING),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				coverageOverlapNote({ from: "2026-02-01", to: "2026-09-11" }),
			),
		).toBeInTheDocument();
	});

	it("draws no coverage note while every staged file covers the same window", async () => {
		await seed(cleanPair());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		expect(
			screen.queryByText(COVERAGE_DIFFERS_HEADING),
		).not.toBeInTheDocument();
		// nothing found and nothing to read, so the section is not there at all
		expect(screen.queryByText("Worth a look")).not.toBeInTheDocument();
	});

	it("states the note without a press, and lets Save go anyway", async () => {
		await seed(spreadPair());
		const made = calls();
		renderPanel({ calls: made.calls });
		const note = await screen.findByText(COVERAGE_DIFFERS_HEADING);

		// a strip promises a list behind it; this one has none, so it is not a press
		expect(note.closest("button")).toBeNull();

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(made.calls.importNap).toHaveBeenCalled());
	});
});

describe("Save", () => {
	it("sends every new agent and every new product before the files", async () => {
		await seed(threeFiles());
		const made = calls();
		renderPanel({ calls: made.calls });
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(toasted).toHaveBeenCalled());
		expect(made.calls.saveChoices).toHaveBeenCalledWith({
			agents: [
				{ agentCode: "70106990", name: "VILLAMOR, KARINA" },
				{ agentCode: "70180023", name: "LAZARO, RENATO" },
			],
			plans: [
				{
					contractTypeCode: "RLP",
					fullName: "PRULINK ASSURANCE ACCOUNT PLUS",
				},
			],
		});
		expect(made.order).toEqual([
			"choices",
			"AGENT_LIST",
			"NAP",
			"POLICIES_ISSUED",
		]);
	});

	it("clears a draft every step answered and falls back to the slots", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		expect(
			await screen.findByRole("button", {
				name: "Choose file for NAP",
			}),
		).toBeInTheDocument();
		await waitFor(async () => expect(await loadDraft()).toBeNull());
	});

	it("hands the finished run to its caller once, whether or not every step went", async () => {
		await seed(threeFiles());
		const onSaved = vi.fn();
		renderPanel({
			calls: calls({
				importNap: vi.fn(async () => {
					throw new Error("offline");
				}),
			}).calls,
			onSaved,
		});
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		// a run that only got halfway still moved rows, so the loader is re-read either way
		await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
		expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ complete: false });
	});

	it("keeps the draft and offers the press again when a step never went", async () => {
		await seed(threeFiles());
		const made = calls({
			importNap: vi.fn(async () => {
				throw new Error("offline");
			}),
		});
		renderPanel({ calls: made.calls });
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		expect(await screen.findByText("NAP was not imported")).toBeInTheDocument();
		expect(
			screen.getByText(/Your draft is still here — press Save again/),
		).toBeInTheDocument();
		expect(screen.getByText(keptSinceLabel(STAGED_AT))).toBeInTheDocument();
		expect(await loadDraft()).not.toBeNull();
		// the press is still on screen carrying its own refusal; nothing is owed a toast
		expect(toasted).not.toHaveBeenCalled();
	});
});

describe("what a finished run leaves behind", () => {
	/** the one report that can still go in on its own, so its outcome is the whole of the run */
	const onlyAgentList = (): Draft =>
		stage(null, agentList(), file("AGENT LIST.xlsx", 8_000), STAGED_AT);

	const results = () =>
		screen.queryByRole("region", { name: "Import results" });

	const save = async () =>
		await userEvent.click(screen.getByRole("button", { name: "Save" }));

	it("says what went in and how much, and leaves no results section behind", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await save();

		await waitFor(() => expect(toasted).toHaveBeenCalledTimes(1));
		expect(toasted).toHaveBeenCalledWith(
			"Agent List, NAP and Policies Issued imported",
			{
				description:
					"NAP: 1 policy added · 0 changed · 0 removed. Policies Issued: 1 policy stored.",
			},
		);
		expect(results()).toBeNull();
	});

	it("keeps the whole NAP card for a closed month, and raises the toast too", async () => {
		await seed(cleanPair());
		renderPanel({
			calls: calls({
				importNap: vi.fn(async () => ({
					ok: true as const,
					snapshotId: "s2",
					coverage: COVERAGE,
					applied: {
						added: ["10000001"],
						updated: ["10000002", "10000003"],
						removed: ["10000004", "10000005", "10000006"],
					},
					frozen: [
						{
							month: "2026-08",
							agentCode: "70180023",
							policyNumbers: ["10000015"],
							disagreements: [
								{
									kind: "update" as const,
									policyNumber: "10000015",
									transactionDate: "2026-08-12",
									stored: { api: 60_000, ccCredit: 1 },
									inFile: { api: 72_000, ccCredit: 1 },
								},
							],
						},
					],
					unknownAgentCodes: [],
					unclaimedProducts: [],
				})),
			}).calls,
		});
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await save();

		expect(
			await screen.findByText("August 2026 is closed"),
		).toBeInTheDocument();
		// the finding is why the card is on screen; the counts are what it is read against
		expect(screen.getByText("NAP imported")).toBeInTheDocument();
		const counts = screen.getByText("1 policy added").closest("p");
		expect(counts).toHaveTextContent(/^1 policy added 2 changed 3 removed$/);
		expect(toasted).toHaveBeenCalledTimes(1);
	});

	it("shows moved appointment and termination dates in the Agent List card", async () => {
		await seed(onlyAgentList());
		renderPanel({
			calls: calls({
				importAgentList: vi.fn(async () => ({
					ok: true as const,
					snapshotId: "s1",
					coverage: COVERAGE,
					updated: [
						{
							agentCode: "70180023",
							appointmentDate: { from: "2026-01-10", to: "2026-01-15" },
						},
						{
							agentCode: "70180042",
							terminationDate: { from: null, to: "2026-09-10" },
						},
					],
					unknownAgentCodes: [],
				})),
			}).calls,
		});
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await save();

		const table = await screen.findByRole("table", {
			name: "Seats whose dates moved",
		});
		expect(
			within(table)
				.getAllByRole("columnheader")
				.map((head) => head.textContent),
		).toEqual(["Agent code", "Appointed", "Terminated"]);
		const cells = (name: RegExp) =>
			within(within(table).getByRole("row", { name }))
				.getAllByRole("cell")
				.map((cell) => cell.textContent);
		expect(cells(/70180023/)).toEqual([
			"70180023",
			"10 Jan 2026 to 15 Jan 2026",
			"unchanged",
		]);
		expect(cells(/70180042/)).toEqual([
			"70180042",
			"unchanged",
			"none to 10 Sep 2026",
		]);
	});

	it("draws no card for an agent list that moved nothing and named no stranger", async () => {
		await seed(onlyAgentList());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await save();

		await waitFor(() =>
			expect(toasted).toHaveBeenCalledWith("Agent List imported", {
				description: undefined,
			}),
		);
		expect(results()).toBeNull();
	});

	it("leaves a refused pull on screen and says nothing it did not do", async () => {
		await seed(cleanPair());
		renderPanel({
			calls: calls({
				importNap: vi.fn(async () => ({
					ok: false as const,
					reason: "stale-pull" as const,
					pullDate: "2026-09-01",
					newest: "2026-09-15",
				})),
			}).calls,
		});
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await save();

		expect(
			await screen.findByText(/Import refused: this NAP file is older/),
		).toBeInTheDocument();
		expect(results()).not.toBeNull();
		// the report that did go in is named and the refused one is not, on a run that is still complete
		await waitFor(() =>
			expect(toasted).toHaveBeenCalledWith("Policies Issued imported", {
				description: "Policies Issued: 1 policy stored.",
			}),
		);
	});
});

describe("Discard draft", () => {
	it("asks before it clears, and leaves the draft alone when she backs out", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		await userEvent.click(
			screen.getByRole("button", { name: "Discard draft" }),
		);
		const asking = await screen.findByRole("dialog");
		expect(within(asking).getByText("Discard this draft?")).toBeInTheDocument();
		expect(
			within(asking).getByText(REPORT_NAME.AGENT_LIST),
		).toBeInTheDocument();
		expect(within(asking).getByText(REPORT_NAME.NAP)).toBeInTheDocument();
		expect(
			within(asking).getByText(REPORT_NAME.POLICIES_ISSUED),
		).toBeInTheDocument();
		expect(within(asking).getAllByText("Taken off")).toHaveLength(3);

		await userEvent.click(
			within(asking).getByRole("button", { name: "Cancel" }),
		);

		expect(await loadDraft()).not.toBeNull();
	});

	it("clears the draft on the second press", async () => {
		await seed(threeFiles());
		renderPanel();
		await screen.findByText(keptSinceLabel(STAGED_AT));

		const discard = screen.getByRole("button", { name: "Discard draft" });
		expect(discard).toHaveAttribute("data-variant", "destructive");
		await userEvent.click(discard);
		const asking = await screen.findByRole("dialog");
		const confirm = within(asking).getByRole("button", {
			name: "Discard draft",
		});
		expect(confirm).toHaveAttribute("data-variant", "destructive");
		await userEvent.click(confirm);

		expect(
			await screen.findByRole("button", {
				name: "Choose file for NAP",
			}),
		).toBeInTheDocument();
		await waitFor(async () => expect(await loadDraft()).toBeNull());
	});
});
