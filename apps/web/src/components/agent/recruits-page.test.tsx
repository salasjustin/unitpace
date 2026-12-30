// @vitest-environment jsdom
import "@/testing/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qrCode } from "@/recruit/join-qr";
import type { MyRecruitRow } from "@/recruit/my-recruits.server";
import { MONTH_CLOSED } from "./history-refusals";
import { RecruitsPage, type RecruitsPageProps } from "./recruits-page";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const recruit = (over: Partial<MyRecruitRow> & { id: string; name: string }) =>
	({
		email: `${over.id}@example.test`,
		onApp: true,
		signedIn: true,
		invitedBy: { agentCode: "70098765", name: "Divina Grace Espino" },
		via: "link",
		signedUpOn: "2026-09-16",
		examRoute: null,
		agentCode: null,
		codedOn: null,
		currentGroup: "exam",
		nextItem: { id: "exam-results", name: "Results" },
		done: 16,
		total: 25,
		nowAt: { itemName: "Results", sessionOn: null },
		...over,
	}) satisfies MyRecruitRow;

const PAGE: RecruitsPageProps = {
	joinUrl: "https://unit.example/join/Xq3vB7kP2mN9rT4wY6zA1c",
	qrUrl: "https://unit.example/join/Xq3vB7kP2mN9rT4wY6zA1c?via=qr",
	today: "2026-09-24",
	recruits: [
		recruit({
			id: "r-liza",
			name: "Liza Ramos",
			via: "qr",
			signedUpOn: "2026-09-17",
			currentGroup: "application",
			nextItem: { id: "application-tin", name: "Proof of TIN" },
			nowAt: { itemName: "Proof of TIN", sessionOn: null },
			done: 3,
		}),
		recruit({ id: "r-jun", name: "Jun Dela Peña" }),
	],
	onAddRecruit: async () => ({ ok: true, recruitId: "r-new" }),
	onLogTableTop: async () => ({ ok: true, completedGroup: "career-preview" }),
};

const mount = (page: Partial<RecruitsPageProps> = {}) =>
	render(<RecruitsPage {...PAGE} {...page} />);

/** booked into a career preview session, and one added by hand and not booked */
const MAY = recruit({
	id: "r-may",
	name: "May Santos",
	currentGroup: "career-preview",
	nextItem: { id: "career-preview-attended", name: "Career preview" },
	nowAt: { itemName: "Career preview", sessionOn: "2026-10-03" },
	done: 0,
});
const ROSE = recruit({
	id: "r-rose",
	name: "Rose Lim",
	email: null,
	onApp: false,
	signedIn: false,
	via: "added",
	currentGroup: "career-preview",
	nextItem: { id: "career-preview-attended", name: "Career preview" },
	nowAt: { itemName: "Career preview", sessionOn: null },
	done: 0,
});

const rowOf = (name: string) => {
	const row = screen.getByText(name).closest("li");
	if (row === null) throw new Error(`no row holds ${name}`);
	return row;
};

// jsdom draws nothing and has no ClipboardItem; these stand in for the browser's
class FakeClipboardItem {
	constructor(readonly items: Record<string, Promise<Blob>>) {}
}

beforeEach(() => {
	vi.stubGlobal("ClipboardItem", FakeClipboardItem);
	vi.stubGlobal(
		"Path2D",
		class {
			constructor(readonly d: string) {}
		},
	);
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
		fillRect: vi.fn(),
		fill: vi.fn(),
		scale: vi.fn(),
		translate: vi.fn(),
		fillStyle: "",
	} as unknown as CanvasRenderingContext2D);
	vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
		done(new Blob(["png"], { type: "image/png" })),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it("names the page for assistive tech alone, with no crumb and no intro", () => {
	mount();
	const h1 = screen.getByRole("heading", { level: 1, name: "Recruits" });
	expect(h1).toHaveClass("sr-only");
	expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
	expect(screen.queryByRole("navigation")).toBeNull();
	expect(screen.queryByRole("link")).toBeNull();
	expect(screen.queryByText(/send their own papers/)).toBeNull();
});

it("sets the sign-up link on the page, with no card around it", () => {
	mount();
	const link = screen.getByRole("region", { name: "Your sign-up link" });
	expect(link).not.toHaveClass("bg-card");
	expect(link).not.toHaveClass("rounded-lg");
	expect(link).not.toHaveClass("p-4");
});

it("copies the join link and says the copy happened", async () => {
	const user = userEvent.setup();
	mount();
	// user-event installs its own clipboard at setup; the page writes through whichever is there
	const writeText = vi.spyOn(navigator.clipboard, "writeText");
	const link = screen.getByRole("region", { name: "Your sign-up link" });
	expect(within(link).getByText(PAGE.joinUrl)).toBeInTheDocument();

	await user.click(within(link).getByRole("button", { name: "Copy link" }));

	expect(writeText).toHaveBeenCalledWith(PAGE.joinUrl);
	const copied = within(link).getByRole("button", { name: "Copied" });
	expect(copied).toHaveFocus();
	// the mark turns too, so the copy shows to a sighted user as well
	expect(copied.querySelector(".lucide-check")).not.toBeNull();
	expect(copied.querySelector(".lucide-copy")).toBeNull();
});

it("says so when the browser refuses the copy", async () => {
	const user = userEvent.setup();
	mount();
	vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
		new DOMException("denied", "NotAllowedError"),
	);

	await user.click(screen.getByRole("button", { name: "Copy link" }));

	expect(
		screen.getByRole("button", { name: "Couldn't copy" }),
	).toBeInTheDocument();
	expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
	// shown, not only named: the icon alone reads the same as before the press
	const said = screen.getByRole("status");
	expect(said).toHaveTextContent("Couldn't copy the link");
	expect(said).not.toHaveClass("sr-only");
});

it("shows a refused qr copy, and says nothing before a press", async () => {
	const user = userEvent.setup();
	mount();
	expect(screen.getByRole("status")).toBeEmptyDOMElement();
	vi.spyOn(navigator.clipboard, "write").mockRejectedValueOnce(
		new DOMException("denied", "NotAllowedError"),
	);

	await user.click(screen.getByRole("button", { name: "Copy QR code" }));

	expect(
		screen.getByRole("button", { name: "Couldn't copy QR code" }),
	).toBeInTheDocument();
	expect(screen.getByRole("status")).toHaveTextContent(
		"Couldn't copy the QR code",
	);
});

it("sets the qr, the link and its copy press in one row, and shows no label", () => {
	mount();
	const press = screen.getByRole("button", { name: "Copy link" });
	const qr = screen.getByRole("button", { name: "Copy QR code" });
	const link = screen.getByText(PAGE.joinUrl);
	expect(press.parentElement).toBe(link.parentElement);
	expect(qr.parentElement).toBe(link.parentElement);
	expect(press).toHaveClass("size-11");
	expect(press.querySelector(".lucide-copy")).not.toBeNull();
	// the name is for assistive tech; the icon is what shows
	expect(press.querySelector(".sr-only")).toHaveTextContent("Copy link");
});

it("reads heading, then the qr of the qr address, then the link with its copy press", () => {
	mount();
	const card = screen.getByRole("region", { name: "Your sign-up link" });
	const qr = within(card).getByRole("button", { name: "Copy QR code" });
	// no mark on the code until a copy lands
	expect(qr.querySelector(".lucide-check")).toBeNull();
	const drawing = qr.querySelector("svg");
	if (drawing === null) throw new Error("the qr press draws no code");
	const expected = qrCode(PAGE.qrUrl);
	expect(drawing).toHaveAttribute("viewBox", expected.viewBox);
	expect(drawing).toHaveAttribute("shape-rendering", "crispEdges");
	expect(drawing.querySelector("path")).toHaveAttribute("d", expected.path);
	// a thumbnail, sized like the copy press beside it
	expect(drawing).toHaveClass("size-11");

	const order = [
		within(card).getByRole("heading", { name: "Your sign-up link" }),
		qr,
		within(card).getByText(PAGE.joinUrl),
		within(card).getByRole("button", { name: "Copy link" }),
	];
	const inCard = [...card.querySelectorAll("*")];
	const at = order.map((el) => inCard.indexOf(el));
	expect(at).toEqual([...at].sort((a, b) => a - b));
});

it("copies the qr as a png image and says the copy happened", async () => {
	const user = userEvent.setup();
	mount();
	// user-event's clipboard reads a real ClipboardItem back; the page's item is the stand-in above
	const write = vi
		.spyOn(navigator.clipboard, "write")
		.mockResolvedValue(undefined);

	await user.click(screen.getByRole("button", { name: "Copy QR code" }));

	expect(write).toHaveBeenCalledTimes(1);
	const [items] = write.mock.calls[0] ?? [];
	expect(items).toHaveLength(1);
	const item = items?.[0] as unknown as FakeClipboardItem;
	expect(item).toBeInstanceOf(FakeClipboardItem);
	expect(Object.keys(item.items)).toEqual(["image/png"]);
	await expect(item.items["image/png"]).resolves.toHaveProperty(
		"type",
		"image/png",
	);
	const copied = screen.getByRole("button", { name: "QR code copied" });
	expect(copied).toHaveFocus();
	// a mark over the code, so the copy shows to a sighted user as well
	expect(copied.querySelector(".lucide-check")).not.toBeNull();
});

it("says so when the browser refuses the qr copy", async () => {
	const user = userEvent.setup();
	mount();
	vi.spyOn(navigator.clipboard, "write").mockRejectedValueOnce(
		new DOMException("denied", "NotAllowedError"),
	);

	await user.click(screen.getByRole("button", { name: "Copy QR code" }));

	const failed = screen.getByRole("button", { name: "Couldn't copy QR code" });
	expect(failed.querySelector(".lucide-check")).toBeNull();
});

it("says so where the browser has no image clipboard at all", async () => {
	const user = userEvent.setup();
	vi.stubGlobal("ClipboardItem", undefined);
	mount();

	await user.click(screen.getByRole("button", { name: "Copy QR code" }));

	expect(
		screen.getByRole("button", { name: "Couldn't copy QR code" }),
	).toBeInTheDocument();
});

it("heads the list Recruits, with the table's own summary beside it and no count of its own", () => {
	mount();
	const heading = screen.getByRole("heading", { level: 2, name: "Recruits" });
	expect(heading.parentElement).toContainElement(
		screen.getByText("2 in progress"),
	);
	expect(heading.closest("section")).toHaveAttribute(
		"aria-labelledby",
		heading.id,
	);
	expect(screen.queryByText(/signed up this month/)).toBeNull();
});

it("lists each recruit in the recruit table, with email, stage and progress, and no inviter", () => {
	mount();
	const rows = within(
		screen.getByRole("list", { name: "Recruits" }),
	).getAllByRole("listitem");
	expect(rows).toHaveLength(2);
	const [liza, jun] = rows;
	expect(liza).toHaveTextContent("Liza Ramos");
	expect(liza).toHaveTextContent("r-liza@example.test");
	expect(liza).toHaveTextContent("Now at Proof of TIN");
	expect(liza).toHaveTextContent("3 of 25 done");
	expect(liza).toHaveTextContent("via QR");
	expect(liza).toHaveTextContent("17 Sep");
	expect(jun).toHaveTextContent("Jun Dela Peña");
	expect(screen.queryByText(/invited by/i)).toBeNull();
	expect(screen.queryByText("Divina Grace Espino")).toBeNull();
	expect(screen.queryByRole("link")).toBeNull();
});

it("says plainly that there are no recruits yet", () => {
	mount({ recruits: [] });
	expect(screen.getByText("No recruits yet.")).toBeInTheDocument();
	expect(screen.queryByRole("list", { name: "Recruits" })).toBeNull();
	expect(screen.queryByText(/signed up this month/)).toBeNull();
});

describe("Now at", () => {
	it("reads the step and its session's day, or the step alone", () => {
		mount({ recruits: [MAY, ROSE, ...PAGE.recruits] });
		const may = rowOf("May Santos");
		expect(may).toHaveTextContent("Now at Career preview Sat 3 Oct");
		// the day is its own element beside the step, with no separator between them
		const day = within(may).getByText("Sat 3 Oct");
		expect(day.tagName).toBe("TIME");
		expect(day).toHaveClass("text-caption");
		expect(may).not.toHaveTextContent(/[·,]/);
		expect(rowOf("Rose Lim")).toHaveTextContent(/Now at Career preview(?! ·)/);
		expect(rowOf("Liza Ramos")).toHaveTextContent("Now at Proof of TIN");
	});

	it("marks a recruit added by hand as not on the app", () => {
		mount({ recruits: [ROSE] });
		expect(rowOf("Rose Lim")).toHaveTextContent("not on the app");
		expect(rowOf("Rose Lim")).toHaveTextContent("added by hand");
	});
});

describe("Add recruit", () => {
	it("adds someone by name alone", async () => {
		const user = userEvent.setup();
		const onAddRecruit = vi.fn<RecruitsPageProps["onAddRecruit"]>(async () => ({
			ok: true,
			recruitId: "r-new",
		}));
		mount({ onAddRecruit });
		await user.click(screen.getByRole("button", { name: "Add recruit" }));
		const dialog = within(screen.getByRole("dialog", { name: "Add recruit" }));
		expect(dialog.queryByText("Invited by")).toBeNull();
		await user.type(dialog.getByLabelText("Name"), "  Rose Lim ");
		await user.click(dialog.getByRole("button", { name: "Add" }));
		expect(onAddRecruit).toHaveBeenCalledExactlyOnceWith({ name: "Rose Lim" });
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(toast.success).toHaveBeenCalledWith("Rose Lim added.");
	});

	it("holds a blank name at the name box", async () => {
		const user = userEvent.setup();
		const onAddRecruit = vi.fn<RecruitsPageProps["onAddRecruit"]>();
		mount({ onAddRecruit });
		await user.click(screen.getByRole("button", { name: "Add recruit" }));
		await user.click(screen.getByRole("button", { name: "Add" }));
		expect(onAddRecruit).not.toHaveBeenCalled();
		const name = screen.getByLabelText("Name");
		expect(name).toHaveAccessibleDescription("Enter their name.");
		expect(name).toHaveFocus();
	});

	it("draws a refusal beside the press", async () => {
		const user = userEvent.setup();
		mount({
			onAddRecruit: async () => ({ ok: false, reason: "no_agent_code" }),
		});
		await user.click(screen.getByRole("button", { name: "Add recruit" }));
		await user.type(screen.getByLabelText("Name"), "Rose Lim");
		await user.click(screen.getByRole("button", { name: "Add" }));
		expect(
			screen.getByRole("button", { name: "Add" }),
		).toHaveAccessibleDescription(
			"Only a seat with an agent code has recruits of its own.",
		);
	});

	it("is there before anyone has signed up", () => {
		mount({ recruits: [] });
		screen.getByRole("button", { name: "Add recruit" });
	});
});

describe("Log table top", () => {
	it("is offered only on a recruit whose career preview is still to do", () => {
		mount({ recruits: [MAY, ROSE, ...PAGE.recruits] });
		expect(
			screen
				.getAllByRole("button", { name: /^Log table top/ })
				.map((press) => press.getAttribute("aria-label")),
		).toEqual(["Log table top, May Santos", "Log table top, Rose Lim"]);
	});

	it("logs the day picked, opening on today", async () => {
		const user = userEvent.setup();
		const onLogTableTop = vi.fn<RecruitsPageProps["onLogTableTop"]>(
			async () => ({ ok: true, completedGroup: "career-preview" }),
		);
		mount({ recruits: [ROSE], onLogTableTop });
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		const date = screen.getByLabelText("Date");
		expect(date).toHaveValue("2026-09-24");
		fireEvent.change(date, { target: { value: "2026-09-20" } });
		await user.click(screen.getByRole("button", { name: "Log" }));
		expect(onLogTableTop).toHaveBeenCalledExactlyOnceWith({
			recruitId: "r-rose",
			doneOn: "2026-09-20",
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("offers no day before the open month", async () => {
		const user = userEvent.setup();
		mount({ recruits: [ROSE] });
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		// today is 24 Sep, past the 5th, so august is closed
		expect(screen.getByLabelText("Date")).toHaveAttribute("min", "2026-09-01");
	});

	it("holds a day before the open month at the date box, in the month rule's own words", async () => {
		const user = userEvent.setup();
		const onLogTableTop = vi.fn<RecruitsPageProps["onLogTableTop"]>();
		mount({ recruits: [ROSE], onLogTableTop });
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		fireEvent.change(screen.getByLabelText("Date"), {
			target: { value: "2026-08-31" },
		});
		await user.click(screen.getByRole("button", { name: "Log" }));
		expect(onLogTableTop).not.toHaveBeenCalled();
		const date = screen.getByLabelText("Date");
		expect(date).toHaveAccessibleDescription(MONTH_CLOSED);
		expect(date).toHaveFocus();
	});

	it("holds a day after today at the date box", async () => {
		const user = userEvent.setup();
		const onLogTableTop = vi.fn<RecruitsPageProps["onLogTableTop"]>();
		mount({ recruits: [ROSE], onLogTableTop });
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		fireEvent.change(screen.getByLabelText("Date"), {
			target: { value: "2026-09-25" },
		});
		await user.click(screen.getByRole("button", { name: "Log" }));
		expect(onLogTableTop).not.toHaveBeenCalled();
		const date = screen.getByLabelText("Date");
		expect(date).toHaveAccessibleDescription("Pick today or an earlier day.");
		expect(date).toHaveFocus();
	});

	it("draws a future day the write refused at the date box", async () => {
		const user = userEvent.setup();
		mount({
			recruits: [ROSE],
			onLogTableTop: async () => ({ ok: false, reason: "future_day" }),
		});
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		await user.click(screen.getByRole("button", { name: "Log" }));
		expect(screen.getByLabelText("Date")).toHaveAccessibleDescription(
			"Pick today or an earlier day.",
		);
	});

	it("draws a career preview done already beside the press", async () => {
		const user = userEvent.setup();
		mount({
			recruits: [ROSE],
			onLogTableTop: async () => ({ ok: false, reason: "already_done" }),
		});
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		await user.click(screen.getByRole("button", { name: "Log" }));
		expect(
			screen.getByRole("button", { name: "Log" }),
		).toHaveAccessibleDescription("Their career preview is already done.");
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});
});

describe("focus", () => {
	it("hands focus back to Add recruit when its dialog is cancelled", async () => {
		const user = userEvent.setup();
		mount();
		await user.click(screen.getByRole("button", { name: "Add recruit" }));
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByRole("button", { name: "Add recruit" })).toHaveFocus();
	});

	it("hands focus back to the row's Log table top when its dialog is cancelled", async () => {
		const user = userEvent.setup();
		mount({ recruits: [ROSE] });
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		).toHaveFocus();
	});

	it("marks a refused field invalid before focus lands on it", async () => {
		const user = userEvent.setup();
		mount({ recruits: [ROSE] });
		await user.click(
			screen.getByRole("button", { name: "Log table top, Rose Lim" }),
		);
		const date = screen.getByLabelText("Date");
		fireEvent.change(date, { target: { value: "2026-09-25" } });
		const seen: (string | null)[] = [];
		date.addEventListener("focus", () =>
			seen.push(date.getAttribute("aria-invalid")),
		);
		await user.click(screen.getByRole("button", { name: "Log" }));
		expect(seen).toEqual(["true"]);
	});

	it("marks a blank name invalid before focus lands on it", async () => {
		const user = userEvent.setup();
		mount();
		await user.click(screen.getByRole("button", { name: "Add recruit" }));
		const name = screen.getByLabelText("Name");
		const seen: (string | null)[] = [];
		name.addEventListener("focus", () =>
			seen.push(name.getAttribute("aria-describedby")),
		);
		await user.click(screen.getByRole("button", { name: "Add" }));
		expect(seen).toHaveLength(1);
		expect(seen[0]).not.toBeNull();
	});
});
