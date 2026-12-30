import { useSyncExternalStore } from "react";

// tailwind's md
const MD_UP = "(min-width: 48rem)";

const onMdChange = (onChange: () => void) => {
	const list = window.matchMedia(MD_UP);
	list.addEventListener("change", onChange);
	return () => list.removeEventListener("change", onChange);
};

/** the viewport is md or wider; false on the server, which draws the phone's layout */
export const useMdUp = () =>
	useSyncExternalStore(
		onMdChange,
		() => window.matchMedia(MD_UP).matches,
		() => false,
	);
