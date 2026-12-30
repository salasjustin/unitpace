import { CheckIcon, CopyIcon } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import {
	AddRecruit,
	type AddRecruitProps,
} from "@/components/recruit/add-recruit";
import { RecruitList } from "@/components/recruit/recruit-list";
import { Button } from "@/components/ui/button";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import { type QrDrawing, qrCode } from "@/recruit/join-qr";
import type { MyRecruitRow, MyRecruits } from "@/recruit/my-recruits.server";
import { weekdayDayLabel } from "./format";
import {
	LogTableTopDialog,
	type LogTableTopDialogProps,
} from "./log-table-top";

export type RecruitsPageProps = Pick<MyRecruits, "joinUrl" | "qrUrl"> & {
	/** newest first: every one signed in from this agent's link or qr, or added by hand */
	recruits: MyRecruitRow[];
	/** manila yyyy-mm-dd */
	today: string;
	/** answers with the add's outcome, and re-reads the page before answering once it lands */
	onAddRecruit: Extract<AddRecruitProps, { agents?: undefined }>["onAdd"];
	/** the same, for a table top on one of their recruits */
	onLogTableTop: LogTableTopDialogProps["onLog"];
	className?: string;
};

/** where the recruit is, and beside it the day of its session when they are down for one */
function NowAt({ nowAt }: { nowAt: NonNullable<MyRecruitRow["nowAt"]> }) {
	if (nowAt.sessionOn === null) return nowAt.itemName;
	return (
		<>
			{nowAt.itemName}{" "}
			<time
				className="text-caption font-regular text-muted-foreground"
				dateTime={nowAt.sessionOn}
			>
				{weekdayDayLabel(nowAt.sessionOn)}
			</time>
		</>
	);
}

// the career preview is the journey's first group and holds one item, so a recruit still in it
// has not done it
const owesCareerPreview = (recruit: MyRecruitRow) =>
	recruit.currentGroup === "career-preview";

/**
 * the agent's side of recruiting: their sign-up link to hand out, who has used it, and whoever
 * they add by hand. the one step the agent logs is a table top, which closes a career preview
 */
export function RecruitsPage({
	joinUrl,
	qrUrl,
	recruits,
	today,
	onAddRecruit,
	onLogTableTop,
	className,
}: RecruitsPageProps) {
	const recruitsHeadingId = useId();
	const [logging, setLogging] = useState<MyRecruitRow | null>(null);
	useFocusReturn(logging !== null);
	const add = <AddRecruit onAdd={onAddRecruit} />;
	const recruitsHeading = (
		<h2 className="font-display text-brand-lg" id={recruitsHeadingId}>
			Recruits
		</h2>
	);
	return (
		<div className={cn("flex flex-col gap-5", className)}>
			{/* the nav names the screen */}
			<h1 className="sr-only">Recruits</h1>

			<SignUpLink joinUrl={joinUrl} qrUrl={qrUrl} />

			<section
				aria-labelledby={recruitsHeadingId}
				className="flex flex-col gap-3"
			>
				{recruits.length === 0 ? (
					<>
						<div className="flex flex-wrap items-center justify-between gap-3">
							{recruitsHeading}
							{add}
						</div>
						<p className="text-note text-muted-foreground">No recruits yet.</p>
					</>
				) : (
					// the agent invited every one of them, and a recruit's page is the UM's alone
					<RecruitList
						action={add}
						heading={recruitsHeading}
						nowAt={(recruit) =>
							recruit.nowAt === null ? null : <NowAt nowAt={recruit.nowAt} />
						}
						recruits={recruits}
						rowAction={(recruit) =>
							owesCareerPreview(recruit) ? (
								<Button
									aria-label={`Log table top, ${recruit.name}`}
									className="h-11 border-input px-2.5 pointer-fine:h-8"
									onClick={() => setLogging(recruit)}
									type="button"
									variant="outline"
								>
									Log table top
								</Button>
							) : null
						}
						showInviter={false}
						today={today}
					/>
				)}
			</section>

			{logging === null ? null : (
				<LogTableTopDialog
					onLog={onLogTableTop}
					onOpenChange={(open) => {
						if (!open) setLogging(null);
					}}
					recruit={logging}
					today={today}
				/>
			)}
		</div>
	);
}

type Copy = "idle" | "copied" | "failed";

const linkCopyName: Record<Copy, string> = {
	idle: "Copy link",
	copied: "Copied",
	failed: "Couldn't copy",
};

const qrCopyName: Record<Copy, string> = {
	idle: "Copy QR code",
	copied: "QR code copied",
	failed: "Couldn't copy QR code",
};

/** a refused copy, shown under the row: the presses are icons, so their names alone show nothing */
const copyRefused = {
	link: "Couldn't copy the link",
	qr: "Couldn't copy the QR code",
};

/** a copy press's state: a refusal lands as failed, never a throw */
function useCopy(write: () => Promise<void>) {
	const [copy, setCopy] = useState<Copy>("idle");
	const run = async () => {
		try {
			await write();
			setCopy("copied");
		} catch {
			// no clipboard permission, no image clipboard, or no clipboard at all off https: the
			// link stays on screen to copy by hand
			setCopy("failed");
		}
	};
	return [copy, run] as const;
}

/** image pixels per qr module: every module lands on whole pixels, so the png stays crisp */
const PNG_MODULE_PX = 8;

/**
 * the qr as a png, painted in the colours the page drew it in. a promise rather than a blob, so
 * the ClipboardItem is built inside the press: safari refuses a write that awaited first
 */
function qrPng({ viewBox, path }: QrDrawing, drawn: Element): Promise<Blob> {
	return new Promise((resolve, reject) => {
		const [x = 0, y = 0, side = 0] = viewBox.split(" ").map(Number);
		const canvas = document.createElement("canvas");
		canvas.width = side * PNG_MODULE_PX;
		canvas.height = side * PNG_MODULE_PX;
		const context = canvas.getContext("2d");
		if (context === null) {
			reject(new Error("no 2d canvas"));
			return;
		}
		const { backgroundColor, color } = getComputedStyle(drawn);
		context.scale(PNG_MODULE_PX, PNG_MODULE_PX);
		context.translate(-x, -y);
		context.fillStyle = backgroundColor;
		context.fillRect(x, y, side, side);
		context.fillStyle = color;
		context.fill(new Path2D(path));
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("no png"))),
			"image/png",
		);
	});
}

function SignUpLink({ joinUrl, qrUrl }: { joinUrl: string; qrUrl: string }) {
	const headingId = useId();
	const drawing = useRef<SVGSVGElement>(null);
	const qr = useMemo(() => qrCode(qrUrl), [qrUrl]);
	const [linkCopy, copyLink] = useCopy(() =>
		navigator.clipboard.writeText(joinUrl),
	);
	const [qrCopy, copyQr] = useCopy(async () => {
		if (drawing.current === null) throw new Error("the qr is not drawn");
		await navigator.clipboard.write([
			new ClipboardItem({ "image/png": qrPng(qr, drawing.current) }),
		]);
	});

	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-3">
			<h2 className="font-display text-row-title" id={headingId}>
				Your sign-up link
			</h2>
			<div className="flex flex-col">
				<div className="flex items-center gap-2">
					<button
						className="relative shrink-0 rounded-md outline-none focus-visible:shadow-(--ring-focus)"
						onClick={copyQr}
						type="button"
					>
						{/* the quiet zone is inside the view box and unpainted, so the white under it is the
						    margin a scanner needs: no frame or padding around it */}
						<svg
							aria-hidden="true"
							className="block size-11 bg-white text-black"
							ref={drawing}
							shapeRendering="crispEdges"
							viewBox={qr.viewBox}
						>
							<path d={qr.path} fill="currentColor" />
						</svg>
						{qrCopy === "copied" ? (
							<span className="absolute inset-0 flex items-center justify-center">
								<CheckIcon className="size-5 rounded-pill bg-background p-0.5" />
							</span>
						) : null}
						<span className="sr-only">{qrCopyName[qrCopy]}</span>
					</button>
					<p className="min-w-0 truncate font-mono text-ui">{joinUrl}</p>
					<Button
						className="size-11 shrink-0"
						onClick={copyLink}
						size="icon-lg"
						type="button"
						variant="ghost"
					>
						{linkCopy === "copied" ? (
							<CheckIcon className="size-5" />
						) : (
							<CopyIcon className="size-5" />
						)}
						<span className="sr-only">{linkCopyName[linkCopy]}</span>
					</Button>
				</div>
				{/* mounted empty so a refusal written into it is announced; the space above comes with the words */}
				<div
					className="flex flex-col text-note font-medium text-destructive not-empty:pt-1.5"
					role="status"
				>
					{qrCopy === "failed" ? <p>{copyRefused.qr}</p> : null}
					{linkCopy === "failed" ? <p>{copyRefused.link}</p> : null}
				</div>
			</div>
		</section>
	);
}
