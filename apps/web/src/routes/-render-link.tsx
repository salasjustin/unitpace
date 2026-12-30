import { Link } from "@tanstack/react-router";
import type { RenderLink } from "@/components/app-shell/app-shell";

// the shell decides which link is the current page; activeProps keeps Link from adding its own
// "active" class on top, and activeOptions stops it calling a parent path current under its children
export const renderLink: RenderLink = ({ to, exact, ...props }) => (
	<Link activeOptions={{ exact }} activeProps={{}} to={to} {...props} />
);
