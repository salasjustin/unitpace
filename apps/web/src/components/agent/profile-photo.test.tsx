// @vitest-environment jsdom
import "@/testing/dom";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportCrop } from "./photo-export";
import {
	ProfilePhoto,
	type SavePhoto,
	type SavePhotoOutcome,
} from "./profile-photo";

// jsdom lays nothing out, so the real cropper never measures an image; this one reports a crop
// when its image loads, as the real one does once it has measured
vi.mock("react-easy-crop", () => ({
	default: (props: {
		image: string;
		classes: { cropAreaClassName: string };
		keyboardStep: number;
		mediaProps: { onError: () => void };
		onCropComplete: (area: unknown, pixels: unknown) => void;
	}) => (
		<img
			alt=""
			className={props.classes.cropAreaClassName}
			data-keyboard-step={props.keyboardStep}
			data-testid="crop-media"
			onError={props.mediaProps.onError}
			onLoad={() =>
				props.onCropComplete(
					{ x: 0, y: 0, width: 100, height: 100 },
					{ x: 10, y: 20, width: 640, height: 640 },
				)
			}
			src={props.image}
		/>
	),
}));

// jsdom has no canvas encoder
vi.mock("./photo-export", () => ({
	exportCrop: vi.fn(
		async () => new File(["webp"], "photo.webp", { type: "image/webp" }),
	),
}));

const createObjectURL = vi.fn(() => "blob:picked");
const revokeObjectURL = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(URL, { createObjectURL, revokeObjectURL });
});

function mount(
	onSavePhoto: SavePhoto = vi.fn(async () => ({ ok: true }) as const),
) {
	const { container } = render(
		<ProfilePhoto
			image={null}
			name="Divina Espino"
			onSavePhoto={onSavePhoto}
		/>,
	);
	const picker = container.querySelector<HTMLInputElement>("input[type=file]");
	if (picker === null) throw new Error("no file input");
	return { onSavePhoto, picker };
}

const photo = () => new File(["png"], "me.png", { type: "image/png" });
const avatar = () => screen.getByRole("button", { name: "Change photo" });
const saveButton = () => screen.getByRole("button", { name: "Save" });

async function pickAndOpen(onSavePhoto?: SavePhoto) {
	const user = userEvent.setup();
	const mounted = mount(onSavePhoto);
	await user.upload(mounted.picker, photo());
	fireEvent.load(screen.getByTestId("crop-media"));
	return {
		user,
		...mounted,
		dialog: screen.getByRole("dialog", { name: "Change photo" }),
	};
}

describe("ProfilePhoto", () => {
	it("is one button named Change photo, drawing initials when there is no photo", () => {
		mount();
		expect(avatar()).toHaveTextContent("DE");
		expect(screen.getAllByRole("button")).toHaveLength(1);
	});

	it("opens the image picker on the avatar's press", async () => {
		const user = userEvent.setup();
		const { picker } = mount();
		const opened = vi.fn();
		picker.addEventListener("click", opened);
		await user.click(avatar());
		expect(opened).toHaveBeenCalledOnce();
		expect(picker).toHaveAttribute("accept", "image/*");
	});

	it("opens the crop on a picked file, with a labelled zoom", async () => {
		const { dialog } = await pickAndOpen();
		expect(createObjectURL).toHaveBeenCalledOnce();
		expect(screen.getByTestId("crop-media")).toHaveAttribute(
			"src",
			"blob:picked",
		);
		expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("1");
		expect(dialog).toContainElement(saveButton());
		expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
	});

	it("saves the cropped square as a file and closes", async () => {
		const { user, onSavePhoto } = await pickAndOpen();
		await user.click(saveButton());
		expect(exportCrop).toHaveBeenCalledWith("blob:picked", {
			x: 10,
			y: 20,
			width: 640,
			height: 640,
		});
		expect(onSavePhoto).toHaveBeenCalledWith(expect.any(File));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(revokeObjectURL).toHaveBeenCalledWith("blob:picked");
	});

	it("reads Saving… while the save is in flight", async () => {
		let answer: (outcome: SavePhotoOutcome) => void = () => {};
		const { user } = await pickAndOpen(
			() => new Promise((resolve) => (answer = resolve)),
		);
		await user.click(saveButton());
		const pending = screen.getByRole("button", { name: "Saving…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		await act(async () => answer({ ok: true }));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it.each([
		["too-large", "That photo is too big. Try another."],
		["bad-type", "Use a JPG, PNG or WebP photo."],
		["bad-owner", "The photo didn't save. Try again."],
	] as const)(
		"keeps the crop open and says why on %s",
		async (reason, line) => {
			const { user } = await pickAndOpen(async () => ({ ok: false, reason }));
			await user.click(saveButton());
			expect(saveButton()).toHaveAccessibleDescription(line);
			expect(screen.getByRole("dialog")).toBeVisible();
		},
	);

	it("says try again when the save throws", async () => {
		const { user } = await pickAndOpen(async () => {
			throw new Error("offline");
		});
		await user.click(saveButton());
		expect(saveButton()).toHaveAccessibleDescription(
			"The photo didn't save. Try again.",
		);
	});

	it("holds Save on a file the browser can't draw", async () => {
		const { user, onSavePhoto } = await pickAndOpen();
		fireEvent.error(screen.getByTestId("crop-media"));
		await user.click(saveButton());
		expect(onSavePhoto).not.toHaveBeenCalled();
		expect(saveButton()).toHaveAccessibleDescription(
			"Use a JPG, PNG or WebP photo.",
		);
	});

	it("draws the crop area's keyboard ring as a solid outline", async () => {
		await pickAndOpen();
		const area = screen.getByTestId("crop-media");
		// outline-none would set the outline style the ring reads to none
		expect(area).not.toHaveClass("outline-none");
		expect(area).toHaveClass(
			"focus-visible:outline-2",
			"focus-visible:outline-solid",
		);
	});

	it("pans 10px per arrow press", async () => {
		await pickAndOpen();
		expect(screen.getByTestId("crop-media")).toHaveAttribute(
			"data-keyboard-step",
			"10",
		);
	});

	it("zooms by a tenth per arrow press, within the range", async () => {
		const { user } = await pickAndOpen();
		const zoom = screen.getByRole("slider", { name: "Zoom" });
		zoom.focus();
		await user.keyboard("{ArrowRight}{ArrowUp}");
		expect(zoom).toHaveValue("1.2");
		await user.keyboard("{ArrowLeft}{ArrowDown}{ArrowDown}");
		expect(zoom).toHaveValue("1");
	});

	it("lets the crop square shrink so the actions stay inside the sheet", async () => {
		await pickAndOpen();
		const column = screen.getByRole("slider", { name: "Zoom" }).parentElement
			?.parentElement;
		expect(column).toHaveClass("min-h-0", "flex-1");
		expect(column).toContainElement(screen.getByTestId("crop-media"));
	});

	it("lets the picked file go on Cancel", async () => {
		const { user, onSavePhoto } = await pickAndOpen();
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onSavePhoto).not.toHaveBeenCalled();
		expect(revokeObjectURL).toHaveBeenCalledWith("blob:picked");
	});

	it("hands focus back to the avatar when the crop closes", async () => {
		const user = userEvent.setup();
		const { picker } = mount();
		// the avatar opens the browser's picker, which leaves focus where it was
		avatar().focus();
		fireEvent.change(picker, { target: { files: [photo()] } });
		fireEvent.load(screen.getByTestId("crop-media"));

		await user.click(screen.getByRole("button", { name: "Cancel" }));

		await waitFor(() => expect(avatar()).toHaveFocus());
	});
});
