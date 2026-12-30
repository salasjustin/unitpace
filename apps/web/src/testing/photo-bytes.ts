const SIGNATURE: Record<string, number[]> = {
	"image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
	"image/jpeg": [0xff, 0xd8, 0xff],
	// "RIFF", a 4-byte size the check skips, "WEBP"
	"image/webp": [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
};

/** `size` bytes opening with `type`'s file signature (none for a type outside the allowlist) */
export function photoBytes(type: string, size = 1024, fill = 7) {
	const bytes = new Uint8Array(size).fill(fill);
	bytes.set((SIGNATURE[type] ?? []).slice(0, size));
	return bytes;
}
