import { CameraIcon } from "lucide-react";
import {
	type ChangeEvent,
	type FormEvent,
	useId,
	useRef,
	useState,
} from "react";
import Cropper from "react-easy-crop";
import { initialsOf } from "@/components/app-shell/nav";
import { BottomSheetContent } from "@/components/bottom-sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetTitle } from "@/components/ui/sheet";
import { useFocusReturn } from "@/components/use-focus-return";
import { cn } from "@/lib/utils";
import type { PhotoRefusal } from "@/photo/photo-store.server";
import { SheetFoot } from "./client-sheet";
import { type CropArea, exportCrop } from "./photo-export";

export type SavePhotoOutcome =
	| { ok: true }
	| { ok: false; reason: PhotoRefusal };

export type SavePhoto = (file: File) => Promise<SavePhotoOutcome>;

const TOO_LARGE = "That photo is too big. Try another.";
const BAD_TYPE = "Use a JPG, PNG or WebP photo.";
const SAVE_FAILED = "The photo didn't save. Try again.";

// an outline, not the focus shadow: the crop area's own box-shadow is the dimmed surround
const cropAreaFocus = cn(
	"outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus-ring)",
);

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const PAN_KEY_STEP = 10;
// the range keeps a fine step so a drag stays smooth; an arrow press moves by this instead
const ZOOM_KEY_STEP = 0.1;
const ZOOM_KEYS: Partial<Record<string, 1 | -1>> = {
	ArrowUp: 1,
	ArrowRight: 1,
	ArrowDown: -1,
	ArrowLeft: -1,
};

const zoomedBy = (zoom: number, direction: 1 | -1): number => {
	const next = Math.round((zoom + direction * ZOOM_KEY_STEP) * 100) / 100;
	return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
};

const refusalWording = (outcome: SavePhotoOutcome | null): string => {
	if (outcome?.ok === false && outcome.reason === "too-large") return TOO_LARGE;
	if (outcome?.ok === false && outcome.reason === "bad-type") return BAD_TYPE;
	return SAVE_FAILED;
};

export interface ProfilePhotoProps {
	name: string;
	/** a provider's url, one of ours, or null for initials */
	image: string | null;
	onSavePhoto: SavePhoto;
}

/**
 * the avatar is the control: a press opens the file picker, and a picked file opens the crop in a
 * bottom sheet (a centred modal from md up)
 */
export function ProfilePhoto({ name, image, onSavePhoto }: ProfilePhotoProps) {
	const picker = useRef<HTMLInputElement>(null);
	const [picked, setPicked] = useState<string | null>(null);
	useFocusReturn(picked !== null);

	const close = () => {
		if (picked !== null) URL.revokeObjectURL(picked);
		setPicked(null);
	};

	const pick = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.currentTarget.files?.[0];
		// cleared so the same file picked again after a cancel still fires a change
		event.currentTarget.value = "";
		if (file === undefined) return;
		setPicked(URL.createObjectURL(file));
	};

	return (
		<>
			<button
				className="relative shrink-0 cursor-pointer rounded-full p-0.5 outline-none hover:shadow-(--ring-outer-strong) focus-visible:shadow-(--ring-focus)"
				onClick={() => picker.current?.click()}
				type="button"
			>
				<Avatar className="size-(--avatar-size)">
					{image === null ? null : <AvatarImage alt="" src={image} />}
					<AvatarFallback
						aria-hidden="true"
						className="bg-(--slate-200) text-(--slate-700)"
					>
						{/* the role sits on a child: the vendored fallback's cn would drop it beside a colour */}
						<span className="text-initials-40">{initialsOf(name)}</span>
					</AvatarFallback>
				</Avatar>
				<span
					aria-hidden="true"
					className="absolute right-0 bottom-0 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-(--ring-outer-strong)"
				>
					<CameraIcon className="size-2.5" />
				</span>
				<span className="sr-only">Change photo</span>
			</button>
			<input
				accept="image/*"
				aria-hidden="true"
				className="sr-only"
				onChange={pick}
				ref={picker}
				tabIndex={-1}
				type="file"
			/>
			<Sheet
				onOpenChange={(open) => {
					if (!open) close();
				}}
				open={picked !== null}
			>
				<BottomSheetContent aria-describedby={undefined}>
					{picked === null ? null : (
						<CropBody onDone={close} onSavePhoto={onSavePhoto} src={picked} />
					)}
				</BottomSheetContent>
			</Sheet>
		</>
	);
}

function CropBody({
	src,
	onSavePhoto,
	onDone,
}: {
	src: string;
	onSavePhoto: SavePhoto;
	onDone: () => void;
}) {
	const idBase = useId();
	const zoomId = `${idBase}-zoom`;
	const refusalId = `${idBase}-refusal`;
	const [crop, setCrop] = useState({ x: 0, y: 0 });
	const [zoom, setZoom] = useState(MIN_ZOOM);
	// null until the image has loaded and the cropper has measured it
	const [area, setArea] = useState<CropArea | null>(null);
	const [unreadable, setUnreadable] = useState(false);
	const [saving, setSaving] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving || unreadable || area === null) return;
		setSaving(true);
		setRefusal(null);
		const outcome = await exportCrop(src, area)
			.then(onSavePhoto)
			.catch(() => null);
		if (outcome?.ok) return onDone();
		setSaving(false);
		setRefusal(refusalWording(outcome));
	};

	return (
		<form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={save}>
			<div className="flex shrink-0 px-4 pb-3">
				<SheetTitle>
					{/* the role sits on a child: the vendored title's cn would drop it */}
					<span className="font-display text-h4">Change photo</span>
				</SheetTitle>
			</div>
			{/* on a short screen the crop square gives way, never the title, zoom or actions */}
			<div className="flex min-h-0 flex-1 flex-col gap-4.5 px-4 pb-4.5">
				{/* square by width until the sheet's cap squeezes it; the square inside then follows the height */}
				<div className="@container-size aspect-square min-h-0 w-full">
					<div className="relative mx-auto size-[min(100cqw,100cqh)] overflow-hidden rounded-md bg-(--surface-solid)">
						<Cropper
							aspect={1}
							classes={{ cropAreaClassName: cropAreaFocus }}
							crop={crop}
							cropShape="round"
							cropperProps={{ role: "group", "aria-label": "Crop" }}
							image={src}
							keyboardStep={PAN_KEY_STEP}
							maxZoom={MAX_ZOOM}
							mediaProps={{
								alt: "",
								onError: () => {
									setUnreadable(true);
									setRefusal(BAD_TYPE);
								},
							}}
							minZoom={MIN_ZOOM}
							onCropChange={setCrop}
							onCropComplete={(_, pixels) => setArea(pixels)}
							onZoomChange={setZoom}
							showGrid={false}
							zoom={zoom}
						/>
					</div>
				</div>
				<div className="flex shrink-0 flex-col gap-1.5">
					<label className="text-ui" htmlFor={zoomId}>
						Zoom
					</label>
					<input
						className="h-11 w-full accent-primary"
						id={zoomId}
						max={MAX_ZOOM}
						min={MIN_ZOOM}
						onChange={(event) => setZoom(Number(event.currentTarget.value))}
						onKeyDown={(event) => {
							const direction = ZOOM_KEYS[event.key];
							if (direction === undefined) return;
							event.preventDefault();
							setZoom(zoomedBy(zoom, direction));
						}}
						step={0.01}
						type="range"
						value={zoom}
					/>
				</div>
			</div>
			<SheetFoot
				held={saving || unreadable || area === null}
				label="Save"
				refusal={refusal === null ? null : { at: "press", message: refusal }}
				refusalId={refusalId}
				saving={saving}
			>
				<SheetClose asChild>
					<Button
						className="h-12 w-full rounded-lg"
						type="button"
						variant="ghost"
					>
						<span className="text-button-lg">Cancel</span>
					</Button>
				</SheetClose>
			</SheetFoot>
		</form>
	);
}
